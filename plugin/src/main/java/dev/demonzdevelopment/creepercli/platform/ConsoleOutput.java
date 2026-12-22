package dev.demonzdevelopment.creepercli.platform;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Logger;
import java.util.regex.Pattern;

public final class ConsoleOutput {
    private static final long MAX_CAPTURE_BYTES = 1_048_576L;
    private static final Pattern HEX_LEGACY_FORMAT = Pattern.compile("\u00A7x(?:\u00A7[0-9a-fA-F]){6}");
    private static final Pattern LEGACY_FORMAT = Pattern.compile("\u00A7[0-9a-fk-orxA-FK-ORX]");
    private static final Pattern ANSI_ESCAPE = Pattern.compile("\u001B\\[[0-9;]*[A-Za-z]");
    private static final Pattern LOG_FILE_PREFIX = Pattern.compile(
            "^\\[\\d{2}:\\d{2}:\\d{2}\\]\\s+\\[[^\\]]+/[A-Za-z]+\\](?:\\s+\\[[^\\]]+\\])?:\\s*");
    private static final Pattern BUNGEE_FILE_PREFIX = Pattern.compile(
            "^\\[\\d{2}:\\d{2}:\\d{2}\\s+[A-Za-z]+\\]:\\s*");
    private static final Pattern LOG_STREAM_PREFIX = Pattern.compile(
            "^\\[\\d{2}:\\d{2}:\\d{2}\\]\\s+\\[[A-Za-z]+\\]\\s*");

    private ConsoleOutput() {
    }

    public static String stripFormatting(String line) {
        if (line == null || line.isEmpty()) {
            return "";
        }
        String cleaned = HEX_LEGACY_FORMAT.matcher(line).replaceAll("");
        cleaned = LEGACY_FORMAT.matcher(cleaned).replaceAll("");
        return ANSI_ESCAPE.matcher(cleaned).replaceAll("");
    }

    public static String canonicalKey(String line) {
        String cleaned = stripFormatting(line).trim();
        String withoutPrefix = LOG_FILE_PREFIX.matcher(cleaned).replaceFirst("");
        if (withoutPrefix.equals(cleaned)) {
            withoutPrefix = BUNGEE_FILE_PREFIX.matcher(cleaned).replaceFirst("");
        }
        if (withoutPrefix.equals(cleaned)) {
            withoutPrefix = LOG_STREAM_PREFIX.matcher(cleaned).replaceFirst("");
        }
        return withoutPrefix.trim();
    }

    public static List<String> readNewLogLines(File logFile, long fileOffset, Logger logger) {
        if (logFile == null || fileOffset < 0 || !logFile.isFile()) {
            return List.of();
        }
        try (RandomAccessFile raf = new RandomAccessFile(logFile, "r")) {
            long length = raf.length();
            if (length <= fileOffset) {
                return List.of();
            }
            long start = length - fileOffset > MAX_CAPTURE_BYTES ? length - MAX_CAPTURE_BYTES : fileOffset;
            int toRead = (int) (length - start);
            raf.seek(start);
            byte[] buf = new byte[toRead];
            raf.readFully(buf);
            String chunk = new String(buf, StandardCharsets.UTF_8);
            String[] rawLines = chunk.split("\\r?\\n");
            List<String> lines = new ArrayList<>(rawLines.length);
            for (String raw : rawLines) {
                String cleaned = stripFormatting(raw);
                if (!cleaned.isBlank()) {
                    lines.add(cleaned);
                }
            }
            return lines;
        } catch (IOException e) {
            if (logger != null) {
                logger.warning("exec log capture failed: " + e.getMessage());
            }
            return List.of();
        }
    }

    public static List<String> mergeLines(List<String> primary, List<String> secondary) {
        List<String> result = new ArrayList<>();
        Map<String, Integer> seen = new HashMap<>();
        if (primary != null) {
            for (String raw : primary) {
                String cleaned = stripFormatting(raw);
                if (cleaned.isBlank()) {
                    continue;
                }
                result.add(cleaned);
                String key = canonicalKey(cleaned);
                if (!key.isEmpty()) {
                    seen.merge(key, 1, Integer::sum);
                }
            }
        }
        if (secondary != null) {
            for (String raw : secondary) {
                String cleaned = stripFormatting(raw);
                if (cleaned.isBlank()) {
                    continue;
                }
                String key = canonicalKey(cleaned);
                int remaining = key.isEmpty() ? 0 : seen.getOrDefault(key, 0);
                if (remaining > 0) {
                    if (remaining == 1) {
                        seen.remove(key);
                    } else {
                        seen.put(key, remaining - 1);
                    }
                    continue;
                }
                result.add(cleaned);
            }
        }
        return result;
    }
}
