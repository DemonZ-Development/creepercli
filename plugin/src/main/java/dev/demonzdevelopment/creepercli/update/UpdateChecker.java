package dev.demonzdevelopment.creepercli.update;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.demonzdevelopment.creepercli.CreeperCLIPlugin;
import dev.demonzdevelopment.creepercli.platform.Platform;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class UpdateChecker {
    private static final String PROJECT_SLUG = "creepercli";
    private static final String MODRINTH_PROJECT_ID = "fPKEvBZo";
    private static final String DEMONZ_UPDATES_URL = "https://demonz.org/api/projects/" + PROJECT_SLUG + "/updates";
    private static final String MODRINTH_API_URL = "https://api.modrinth.com/v2/project/" + MODRINTH_PROJECT_ID + "/version";
    private static final String DEMONZ_PAGE_URL = "https://demonz.org/projects/" + PROJECT_SLUG;
    private static final String MODRINTH_PAGE_URL = "https://modrinth.com/project/" + PROJECT_SLUG;
    private static final int MAX_RESPONSE_BYTES = 512 * 1024;
    private static final Pattern MC_VERSION_PATTERN = Pattern.compile("(\\d+\\.\\d+(?:\\.\\d+)?)");

    @FunctionalInterface
    interface Fetcher {
        String fetch(String url, String userAgent) throws IOException;
    }

    record Candidate(String version, String source, String downloadUrl, String channel) {
    }

    record SemVer(int major, int minor, int patch, List<String> prerelease) implements Comparable<SemVer> {
        static SemVer parse(String raw) {
            if (raw == null) return null;
            String cleaned = raw.trim();
            if (cleaned.startsWith("v") || cleaned.startsWith("V")) cleaned = cleaned.substring(1);
            int plus = cleaned.indexOf('+');
            if (plus >= 0) cleaned = cleaned.substring(0, plus);
            if (cleaned.isEmpty()) return null;
            int dash = cleaned.indexOf('-');
            String core = dash >= 0 ? cleaned.substring(0, dash) : cleaned;
            String pre = dash >= 0 ? cleaned.substring(dash + 1) : "";
            String[] nums = core.split("\\.");
            if (nums.length == 0 || nums.length > 4) return null;
            int[] parsed = new int[3];
            for (int i = 0; i < Math.min(3, nums.length); i++) {
                if (nums[i].isEmpty() || !nums[i].chars().allMatch(Character::isDigit)) return null;
                try {
                    parsed[i] = Integer.parseInt(nums[i]);
                } catch (NumberFormatException e) {
                    return null;
                }
            }
            List<String> preParts = new ArrayList<>();
            if (!pre.isEmpty()) {
                for (String part : pre.split("\\.")) {
                    if (part.isEmpty()) return null;
                    preParts.add(part);
                }
            }
            return new SemVer(parsed[0], parsed[1], parsed[2], preParts);
        }

        @Override
        public int compareTo(SemVer other) {
            if (major != other.major) return Integer.compare(major, other.major);
            if (minor != other.minor) return Integer.compare(minor, other.minor);
            if (patch != other.patch) return Integer.compare(patch, other.patch);
            boolean thisEmpty = prerelease.isEmpty();
            boolean otherEmpty = other.prerelease.isEmpty();
            if (thisEmpty && otherEmpty) return 0;
            if (thisEmpty) return 1;
            if (otherEmpty) return -1;
            int max = Math.max(prerelease.size(), other.prerelease.size());
            for (int i = 0; i < max; i++) {
                if (i >= prerelease.size()) return -1;
                if (i >= other.prerelease.size()) return 1;
                String a = prerelease.get(i);
                String b = other.prerelease.get(i);
                if (a.equals(b)) continue;
                boolean aNum = a.chars().allMatch(Character::isDigit);
                boolean bNum = b.chars().allMatch(Character::isDigit);
                if (aNum && bNum) {
                    int cmp = Integer.compare(Integer.parseInt(a), Integer.parseInt(b));
                    if (cmp != 0) return cmp;
                } else if (aNum) {
                    return -1;
                } else if (bNum) {
                    return 1;
                } else {
                    int cmp = a.compareToIgnoreCase(b);
                    if (cmp != 0) return cmp;
                }
            }
            return 0;
        }
    }

    private final CreeperCLIPlugin plugin;
    private final ScheduledExecutorService executor;
    private final Fetcher fetcher;
    private ScheduledFuture<?> task;
    private volatile String latestVersion;
    private volatile String latestSource;
    private volatile String latestUrl;
    private volatile boolean updateAvailable;

    public UpdateChecker(CreeperCLIPlugin plugin, ScheduledExecutorService executor) {
        this(plugin, executor, UpdateChecker::httpGet);
    }

    UpdateChecker(CreeperCLIPlugin plugin, ScheduledExecutorService executor, Fetcher fetcher) {
        this.plugin = plugin;
        this.executor = executor;
        this.fetcher = fetcher;
    }

    public void start() {
        task = executor.scheduleWithFixedDelay(this::checkForUpdates, 5, 4 * 3600L, TimeUnit.SECONDS);
    }

    public void stop() {
        if (task != null) {
            task.cancel(false);
            task = null;
        }
    }

    public void checkForUpdates() {
        String sourceMode = plugin.cfg() == null ? "auto" : plugin.cfg().updateSource();
        String channel = plugin.cfg() == null ? "stable" : plugin.cfg().updateChannel();
        String loader = detectLoader(plugin.platform());
        String mcVersion = isProxyLoader(loader) ? null : extractMcVersion(plugin.platform());
        String current = plugin.version();
        String ua = "DemonZDevelopment/CreeperCLI/" + current + " (https://demonz.org/projects/creepercli)";

        List<Candidate> candidates = new ArrayList<>();
        if (sourceMode.equals("auto") || sourceMode.equals("demonz")) {
            Candidate demonz = fetchDemonzCandidate(current, loader, mcVersion, channel, ua);
            if (demonz != null) candidates.add(demonz);
        }
        if (sourceMode.equals("auto") || sourceMode.equals("modrinth")) {
            Candidate modrinth = fetchModrinthCandidate(loader, mcVersion, channel, ua);
            if (modrinth != null) candidates.add(modrinth);
        }

        Candidate best = selectBestCandidate(current, candidates);
        if (best != null) {
            latestVersion = best.version();
            latestSource = best.source();
            latestUrl = best.downloadUrl();
            updateAvailable = true;
            if (plugin.getLogger() != null) {
                plugin.getLogger().info("[UpdateChecker] A new version of CreeperCLI (v" + best.version()
                        + ") is available on " + best.source() + "!");
                plugin.getLogger().info("[UpdateChecker] Download at: " + best.downloadUrl());
            }
        } else {
            updateAvailable = false;
            latestSource = null;
            latestUrl = null;
        }
    }

    private Candidate fetchDemonzCandidate(String current, String loader, String mcVersion, String channel, String ua) {
        try {
            String body = fetcher.fetch(buildDemonzUrl(current, loader, mcVersion, channel), ua);
            return parseDemonzResponse(body, channel);
        } catch (Exception e) {
            logDebug("DemonZ", e);
            return null;
        }
    }

    private Candidate fetchModrinthCandidate(String loader, String mcVersion, String channel, String ua) {
        try {
            String body = fetcher.fetch(buildModrinthUrl(loader, mcVersion), ua);
            return parseModrinthResponse(body, loader, mcVersion, channel);
        } catch (Exception e) {
            logDebug("Modrinth", e);
            return null;
        }
    }

    private void logDebug(String source, Exception e) {
        if (plugin.cfg() != null && plugin.cfg().debugLog() && plugin.getLogger() != null) {
            plugin.getLogger().warning("[UpdateChecker] Failed to check " + source + ": " + e.getMessage());
        }
    }

    static String buildDemonzUrl(String current, String loader, String mcVersion, String channel) {
        StringBuilder url = new StringBuilder(DEMONZ_UPDATES_URL)
                .append("?current_version=").append(encode(current == null ? "0.0.0" : current))
                .append("&platform=").append(encode(loader))
                .append("&channel=").append(encode(channel));
        if (mcVersion != null && !mcVersion.isEmpty()) {
            url.append("&mc=").append(encode(mcVersion));
        }
        return url.toString();
    }

    static String buildModrinthUrl(String loader, String mcVersion) {
        StringBuilder url = new StringBuilder(MODRINTH_API_URL)
                .append("?loaders=").append(encode("[\"" + loader + "\"]"));
        if (mcVersion != null && !mcVersion.isEmpty()) {
            url.append("&game_versions=").append(encode("[\"" + mcVersion + "\"]"));
        }
        return url.toString();
    }

    static Candidate parseDemonzResponse(String json, String requestedChannel) {
        if (json == null || json.isBlank()) return null;
        JsonElement element = JsonParser.parseString(json);
        if (!element.isJsonObject()) return null;
        JsonObject obj = element.getAsJsonObject();
        String version = optString(obj, "latest_version");
        String channel = optString(obj, "channel");
        if (obj.has("release") && obj.get("release").isJsonObject()) {
            JsonObject release = obj.getAsJsonObject("release");
            if (version == null) version = optString(release, "version");
            if (channel == null) channel = optString(release, "channel");
        }
        if (version == null || SemVer.parse(version) == null) return null;
        String resolvedChannel = channel == null ? "stable" : channel.toLowerCase(Locale.ROOT);
        if (!channelMatches(resolvedChannel, requestedChannel)) return null;
        return new Candidate(version, "DemonZ", DEMONZ_PAGE_URL, resolvedChannel);
    }

    static Candidate parseModrinthResponse(String json, String loader, String mcVersion, String requestedChannel) {
        if (json == null || json.isBlank()) return null;
        JsonElement element = JsonParser.parseString(json);
        if (!element.isJsonArray()) return null;
        Candidate best = null;
        SemVer bestVer = null;
        for (JsonElement item : element.getAsJsonArray()) {
            if (!item.isJsonObject()) continue;
            JsonObject obj = item.getAsJsonObject();
            String version = optString(obj, "version_number");
            SemVer parsed = SemVer.parse(version);
            if (parsed == null) continue;
            String versionType = optString(obj, "version_type");
            String normalizedType = versionType == null ? "release" : versionType.toLowerCase(Locale.ROOT);
            if (!channelMatches(normalizedType, requestedChannel)) continue;
            if (!arrayContainsIgnoreCase(obj.get("loaders"), loader)) continue;
            if (mcVersion != null && !mcVersion.isEmpty() && !arrayContainsIgnoreCase(obj.get("game_versions"), mcVersion)) {
                continue;
            }
            if (bestVer == null || parsed.compareTo(bestVer) > 0) {
                bestVer = parsed;
                best = new Candidate(version, "Modrinth", MODRINTH_PAGE_URL, normalizedType);
            }
        }
        return best;
    }

    static Candidate selectBestCandidate(String currentVersion, List<Candidate> candidates) {
        SemVer current = SemVer.parse(currentVersion);
        if (current == null || candidates == null || candidates.isEmpty()) return null;
        Candidate best = null;
        SemVer bestVer = current;
        for (Candidate candidate : candidates) {
            if (candidate == null) continue;
            SemVer parsed = SemVer.parse(candidate.version());
            if (parsed == null) continue;
            if (parsed.compareTo(bestVer) > 0) {
                bestVer = parsed;
                best = candidate;
            }
        }
        return best;
    }

    static boolean isNewerVersion(String current, String latest) {
        SemVer c = SemVer.parse(current);
        SemVer l = SemVer.parse(latest);
        return c != null && l != null && l.compareTo(c) > 0;
    }

    static boolean channelMatches(String candidateChannel, String requestedChannel) {
        int candidateRank = channelRank(candidateChannel);
        int requestedRank = channelRank(requestedChannel);
        return candidateRank >= requestedRank;
    }

    private static int channelRank(String channel) {
        if (channel == null) return 3;
        return switch (channel.toLowerCase(Locale.ROOT)) {
            case "alpha" -> 0;
            case "beta" -> 1;
            case "rc" -> 2;
            default -> 3;
        };
    }

    static String detectLoader(Platform platform) {
        if (platform == null) return "paper";
        String software = platform.software() == null ? "" : platform.software().toLowerCase(Locale.ROOT);
        String family = platform.family() == null ? "" : platform.family().toLowerCase(Locale.ROOT);
        if (software.contains("purpur")) return "purpur";
        if (software.contains("paper")) return "paper";
        if (software.contains("spigot")) return "spigot";
        if (software.contains("folia")) return "folia";
        if (software.contains("waterfall")) return "waterfall";
        if (software.contains("bungee") || family.equals("bungeecord")) return "bungeecord";
        if (software.contains("velocity") || family.equals("velocity")) return "velocity";
        return "bukkit";
    }

    static boolean isProxyLoader(String loader) {
        return "velocity".equals(loader) || "bungeecord".equals(loader) || "waterfall".equals(loader);
    }

    static String extractMcVersion(Platform platform) {
        if (platform == null || platform.serverVersion() == null) return null;
        Matcher matcher = MC_VERSION_PATTERN.matcher(platform.serverVersion());
        return matcher.find() ? matcher.group(1) : null;
    }

    private static boolean arrayContainsIgnoreCase(JsonElement element, String expected) {
        if (element == null || !element.isJsonArray()) return false;
        for (JsonElement item : element.getAsJsonArray()) {
            if (item.isJsonPrimitive() && item.getAsString().equalsIgnoreCase(expected)) return true;
        }
        return false;
    }

    private static String optString(JsonObject obj, String key) {
        if (obj == null || !obj.has(key) || obj.get(key).isJsonNull()) return null;
        return obj.get(key).getAsString();
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private static String httpGet(String url, String userAgent) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) URI.create(url).toURL().openConnection();
        try {
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("User-Agent", userAgent);
            conn.setRequestProperty("Accept", "application/json");
            if (conn.getResponseCode() != 200) {
                throw new IOException("HTTP " + conn.getResponseCode());
            }
            try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[4096];
                int total = 0;
                int read;
                while ((read = in.read(buf)) != -1) {
                    total += read;
                    if (total > MAX_RESPONSE_BYTES) throw new IOException("Response too large");
                    out.write(buf, 0, read);
                }
                return out.toString(StandardCharsets.UTF_8);
            }
        } finally {
            conn.disconnect();
        }
    }

    public boolean isUpdateAvailable() {
        return updateAvailable;
    }

    public String latestVersion() {
        return latestVersion;
    }

    public String latestSource() {
        return latestSource;
    }

    public String latestUrl() {
        return latestUrl;
    }
}
