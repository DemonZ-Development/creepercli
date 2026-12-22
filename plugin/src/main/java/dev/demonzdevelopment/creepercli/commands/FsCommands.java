

package dev.demonzdevelopment.creepercli.commands;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.demonzdevelopment.creepercli.CreeperCLIPlugin;
import dev.demonzdevelopment.creepercli.CreeperError;
import dev.demonzdevelopment.creepercli.Hashes;
import dev.demonzdevelopment.creepercli.Json;
import dev.demonzdevelopment.creepercli.Protocol;
import dev.demonzdevelopment.creepercli.net.ClientConnection;
import dev.demonzdevelopment.creepercli.net.Session;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.FileVisitResult;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.FileTime;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Set;

public final class FsCommands {
    private static final int MAX_CAT_BYTES = 1024 * 1024;
    private static final long MAX_DIFF_BYTES = 2L * 1024 * 1024;
    private static final int MAX_DIFF_LINES = 20_000;
    private static final int MAX_DU_ENTRIES = 100_000;
    private static final int DIFF_CONTEXT_LINES = 3;

    private record DiffOp(char type, String text) {
    }

    private final CreeperCLIPlugin plugin;

    public FsCommands(CreeperCLIPlugin plugin) {
        this.plugin = plugin;
    }

    public JsonObject pwd(ClientConnection conn) {
        JsonObject res = new JsonObject();
        res.addProperty("cwd", Session.cwdString(conn.session()));
        return res;
    }

    public JsonObject ls(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", ".");
        boolean longFormat = Json.optBool(params, "long", false);
        boolean all = Json.optBool(params, "all", false);
        Path p = conn.resolve(path);
        JsonArray entries = new JsonArray();
        if (Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)) {
            entries.add(entry(p, p.getFileName().toString(), longFormat));
        } else if (Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS)) {
            for (Path child : listChildren(p)) {
                String name = child.getFileName().toString();
                if (!all && name.startsWith(".")) continue;
                entries.add(entry(child, name, longFormat));
            }
        } else {
            throw new CreeperError(Protocol.ERR_NOT_FOUND, "No such file or directory: " + path);
        }
        JsonObject res = new JsonObject();
        res.add("entries", entries);
        res.addProperty("cwd", Session.cwdString(conn.session()));
        res.addProperty("path", plugin.sanitizer().toJailPath(p));
        return res;
    }

    public JsonObject cd(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", "/");
        Path p = conn.resolve(path);
        if (!Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_NOT_DIRECTORY, "Not a directory: " + path);
        }
        Path root = plugin.sanitizer().root();
        conn.session().cwd = root.equals(p) ? "" : root.relativize(p).toString();
        JsonObject res = new JsonObject();
        res.addProperty("cwd", Session.cwdString(conn.session()));
        return res;
    }

    public JsonObject tree(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", ".");
        int depth = clamp(Json.optInt(params, "depth", 3), 0, 6);
        Path p = conn.resolve(path);
        if (!Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_NOT_DIRECTORY, "Not a directory: " + path);
        }
        int[] counter = {0};
        JsonObject res = new JsonObject();
        res.add("children", treeChildren(p, depth, counter));
        res.addProperty("entries", counter[0]);
        res.addProperty("truncated", counter[0] >= 10000);
        res.addProperty("root", plugin.sanitizer().toJailPath(p));
        return res;
    }

    public JsonObject cat(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", null);
        if (path == null) throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "path is required");
        Path p = conn.resolve(path);
        requireFile(p);
        long size;
        try {
            size = Files.size(p);
        } catch (IOException e) {
            throw io(e);
        }
        boolean truncated = size > MAX_CAT_BYTES;
        String content;
        if (truncated) {
            try (RandomAccessFile raf = new RandomAccessFile(p.toFile(), "r")) {
                byte[] buf = new byte[MAX_CAT_BYTES];
                raf.readFully(buf);
                content = new String(buf, StandardCharsets.UTF_8);
            } catch (IOException e) {
                throw io(e);
            }
        } else {
            try {
                content = Files.readString(p, StandardCharsets.UTF_8);
            } catch (IOException e) {
                throw io(e);
            }
        }
        JsonObject res = new JsonObject();
        res.addProperty("content", content);
        res.addProperty("size", size);
        res.addProperty("truncated", truncated);
        return res;
    }

    public JsonObject head(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", null);
        int lines = clamp(Json.optInt(params, "lines", 10), 1, 1000);
        if (path == null) throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "path is required");
        Path p = conn.resolve(path);
        requireFile(p);
        JsonArray arr = new JsonArray();
        int count = 0;
        boolean truncated = false;
        try (BufferedReader r = Files.newBufferedReader(p, StandardCharsets.UTF_8)) {
            String line;
            while (count < lines && (line = r.readLine()) != null) {
                arr.add(line);
                count++;
            }
            if (count == lines) truncated = r.readLine() != null;
        } catch (IOException e) {
            throw io(e);
        }
        JsonObject res = new JsonObject();
        res.add("lines", arr);
        res.addProperty("truncated", truncated);
        return res;
    }

    public JsonObject tail(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", null);
        int lines = clamp(Json.optInt(params, "lines", 10), 1, 1000);
        if (path == null) throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "path is required");
        Path p = conn.resolve(path);
        requireFile(p);
        JsonArray arr = new JsonArray();
        boolean truncated = false;
        try (RandomAccessFile raf = new RandomAccessFile(p.toFile(), "r")) {
            long fileSize = raf.length();
            if (fileSize > 0) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                int linesSeen = 0;
                long pos = fileSize - 1;
                raf.seek(pos);
                if (raf.read() == '\n') pos--;
                while (pos >= 0) {
                    raf.seek(pos);
                    int c = raf.read();
                    if (c == '\n') {
                        linesSeen++;
                        if (linesSeen == lines) {
                            truncated = pos > 0;
                            break;
                        }
                    }
                    bo.write(c);
                    pos--;
                }
                byte[] bytes = bo.toByteArray();
                byte[] reversed = new byte[bytes.length];
                for (int i = 0; i < bytes.length; i++) {
                    reversed[bytes.length - 1 - i] = bytes[i];
                }
                String text = new String(reversed, StandardCharsets.UTF_8);
                String[] split = text.split("\\R", -1);
                for (int i = 0; i < split.length; i++) {
                    String part = split[i];
                    if (i == split.length - 1 && part.isEmpty()) continue;
                    arr.add(part);
                }
            }
        } catch (IOException e) {
            throw io(e);
        }
        JsonObject res = new JsonObject();
        res.add("lines", arr);
        res.addProperty("truncated", truncated);
        return res;
    }

    public JsonObject wc(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", null);
        if (path == null) throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "path is required");
        Path p = conn.resolve(path);
        requireFile(p);
        int lines = 0;
        int words = 0;
        long chars = 0;
        try (BufferedReader r = Files.newBufferedReader(p, StandardCharsets.UTF_8)) {
            String line;
            while ((line = r.readLine()) != null) {
                lines++;
                String trimmed = line.trim();
                if (!trimmed.isEmpty()) {
                    words += trimmed.split("\\s+").length;
                }
                chars += line.length() + 1;
            }
        } catch (IOException e) {
            throw io(e);
        }
        long bytes;
        try {
            bytes = Files.size(p);
        } catch (IOException e) {
            bytes = 0;
        }
        JsonObject res = new JsonObject();
        res.addProperty("lines", lines);
        res.addProperty("words", words);
        res.addProperty("chars", chars);
        res.addProperty("bytes", bytes);
        return res;
    }

    public JsonObject touch(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", null);
        if (path == null) throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "path is required");
        Path p = conn.resolve(path);
        try {
            if (Files.exists(p, LinkOption.NOFOLLOW_LINKS)) {
                Files.setLastModifiedTime(p, FileTime.fromMillis(System.currentTimeMillis()));
            } else {
                Files.createFile(p);
            }
        } catch (IOException e) {
            throw io(e);
        }
        JsonObject res = Json.ok();
        res.addProperty("path", plugin.sanitizer().toJailPath(p));
        return res;
    }

    public JsonObject mkdir(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", null);
        boolean parents = Json.optBool(params, "parents", false);
        if (path == null) throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "path is required");
        Path p = conn.resolve(path);
        if (Files.exists(p, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_ALREADY_EXISTS, "Already exists: " + path);
        }
        try {
            if (parents) {
                Files.createDirectories(p);
            } else {
                Files.createDirectory(p);
            }
        } catch (java.nio.file.FileAlreadyExistsException e) {
            throw new CreeperError(Protocol.ERR_ALREADY_EXISTS, "Already exists: " + path);
        } catch (IOException e) {
            throw io(e);
        }
        JsonObject res = Json.ok();
        res.addProperty("path", plugin.sanitizer().toJailPath(p));
        return res;
    }

    public JsonObject rm(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", null);
        boolean recursive = Json.optBool(params, "recursive", false);
        if (path == null) throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "path is required");
        Path p = conn.resolve(path);
        if (p.equals(plugin.sanitizer().root())) {
            throw new CreeperError(Protocol.ERR_FORBIDDEN, "Cannot remove the jail root");
        }
        if (!Files.exists(p, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_NOT_FOUND, "No such file or directory: " + path);
        }
        try {
            if (Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS)) {
                if (!recursive) {
                    throw new CreeperError(Protocol.ERR_IS_DIRECTORY, "Is a directory (use recursive)");
                }
                deleteTree(p);
            } else {
                Files.delete(p);
            }
        } catch (CreeperError e) {
            throw e;
        } catch (IOException e) {
            throw io(e);
        }
        JsonObject res = Json.ok();
        res.addProperty("path", plugin.sanitizer().toJailPath(p));
        return res;
    }

    public JsonObject cp(ClientConnection conn, JsonObject params) throws CreeperError {
        String src = Json.opt(params, "src", null);
        String dst = Json.opt(params, "dst", null);
        boolean recursive = Json.optBool(params, "recursive", false);
        if (src == null || dst == null) {
            throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "src and dst are required");
        }
        Path s = conn.resolve(src);
        Path d = conn.resolve(dst);
        if (!Files.exists(s, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_NOT_FOUND, "No such file or directory: " + src);
        }
        if (Files.isDirectory(d, LinkOption.NOFOLLOW_LINKS)) {
            d = d.resolve(s.getFileName());
        }
        try {
            if (Files.isDirectory(s, LinkOption.NOFOLLOW_LINKS)) {
                if (!recursive) {
                    throw new CreeperError(Protocol.ERR_IS_DIRECTORY, "src is a directory (use recursive)");
                }
                if (d.normalize().startsWith(s.normalize())) {
                    throw new CreeperError(Protocol.ERR_INVALID_PARAMS,
                            "Cannot copy a directory into itself: " + dst);
                }
                copyTree(s, d);
            } else {
                Files.createDirectories(d.getParent());
                Files.copy(s, d, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.COPY_ATTRIBUTES);
            }
        } catch (CreeperError e) {
            throw e;
        } catch (IOException e) {
            throw io(e);
        }
        JsonObject res = Json.ok();
        res.addProperty("src", plugin.sanitizer().toJailPath(s));
        res.addProperty("dst", plugin.sanitizer().toJailPath(d));
        return res;
    }

    public JsonObject mv(ClientConnection conn, JsonObject params) throws CreeperError {
        String src = Json.opt(params, "src", null);
        String dst = Json.opt(params, "dst", null);
        if (src == null || dst == null) {
            throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "src and dst are required");
        }
        Path s = conn.resolve(src);
        Path d = conn.resolve(dst);
        if (!Files.exists(s, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_NOT_FOUND, "No such file or directory: " + src);
        }
        if (Files.isDirectory(d, LinkOption.NOFOLLOW_LINKS)) {
            d = d.resolve(s.getFileName());
        }
        try {
            Files.move(s, d, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw io(e);
        }
        JsonObject res = Json.ok();
        res.addProperty("src", plugin.sanitizer().toJailPath(s));
        res.addProperty("dst", plugin.sanitizer().toJailPath(d));
        return res;
    }

    public JsonObject hash(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", null);
        if (path == null) throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "path is required");
        Path p = conn.resolve(path);
        requireFile(p);
        try {
            JsonObject res = new JsonObject();
            res.addProperty("path", plugin.sanitizer().toJailPath(p));
            res.addProperty("size", Files.size(p));
            res.addProperty("sha256", Hashes.sha256File(p));
            return res;
        } catch (IOException e) {
            throw io(e);
        }
    }

    public JsonObject du(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", ".");
        Path p = conn.resolve(path);
        if (!Files.exists(p, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_NOT_FOUND, "No such file or directory: " + path);
        }
        long[] bytes = {0};
        int[] files = {0};
        int[] directories = {0};
        boolean[] truncated = {false};
        try {
            if (Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS)) {
                Files.walkFileTree(p, new SimpleFileVisitor<>() {
                    @Override
                    public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                        if (!dir.equals(p)) {
                            directories[0]++;
                            if (files[0] + directories[0] >= MAX_DU_ENTRIES) {
                                truncated[0] = true;
                                return FileVisitResult.TERMINATE;
                            }
                        }
                        return FileVisitResult.CONTINUE;
                    }

                    @Override
                    public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                        if (attrs.isRegularFile()) {
                            bytes[0] += attrs.size();
                            files[0]++;
                            if (files[0] + directories[0] >= MAX_DU_ENTRIES) {
                                truncated[0] = true;
                                return FileVisitResult.TERMINATE;
                            }
                        }
                        return FileVisitResult.CONTINUE;
                    }

                    @Override
                    public FileVisitResult visitFileFailed(Path file, IOException exc) {
                        return FileVisitResult.CONTINUE;
                    }
                });
            } else {
                bytes[0] = sizeOf(p);
                files[0] = 1;
            }
        } catch (IOException e) {
            throw io(e);
        }
        JsonObject res = new JsonObject();
        res.addProperty("path", plugin.sanitizer().toJailPath(p));
        res.addProperty("bytes", bytes[0]);
        res.addProperty("files", files[0]);
        res.addProperty("directories", directories[0]);
        res.addProperty("truncated", truncated[0]);
        return res;
    }

    public JsonObject diff(ClientConnection conn, JsonObject params) throws CreeperError {
        String aPath = Json.opt(params, "a", null);
        String bPath = Json.opt(params, "b", null);
        if (aPath == null || bPath == null) {
            throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "a and b are required");
        }
        Path a = conn.resolve(aPath);
        Path b = conn.resolve(bPath);
        requireFile(a);
        requireFile(b);
        byte[] aBytes;
        byte[] bBytes;
        try {
            long aSize = Files.size(a);
            long bSize = Files.size(b);
            if (aSize > MAX_DIFF_BYTES || bSize > MAX_DIFF_BYTES) {
                throw new CreeperError(Protocol.ERR_PAYLOAD_TOO_LARGE,
                        "Files are too large to diff (max " + MAX_DIFF_BYTES + " bytes each)");
            }
            aBytes = Files.readAllBytes(a);
            bBytes = Files.readAllBytes(b);
        } catch (IOException e) {
            throw io(e);
        }
        boolean identical = Arrays.equals(aBytes, bBytes);
        JsonObject res = new JsonObject();
        res.addProperty("a", plugin.sanitizer().toJailPath(a));
        res.addProperty("b", plugin.sanitizer().toJailPath(b));
        res.addProperty("aSize", aBytes.length);
        res.addProperty("bSize", bBytes.length);
        res.addProperty("identical", identical);
        if (identical) {
            res.addProperty("binary", false);
            res.addProperty("added", 0);
            res.addProperty("removed", 0);
            res.addProperty("diff", "");
            return res;
        }
        String aText = decodeUtf8(aBytes);
        String bText = decodeUtf8(bBytes);
        if (aText == null || bText == null) {
            res.addProperty("binary", true);
            res.addProperty("added", 0);
            res.addProperty("removed", 0);
            res.addProperty("diff", "");
            return res;
        }
        String[] aLines = aText.replace("\r\n", "\n").split("\n", -1);
        String[] bLines = bText.replace("\r\n", "\n").split("\n", -1);
        if (aLines.length > MAX_DIFF_LINES || bLines.length > MAX_DIFF_LINES) {
            throw new CreeperError(Protocol.ERR_PAYLOAD_TOO_LARGE,
                    "Files have too many lines to diff (max " + MAX_DIFF_LINES + ")");
        }
        List<DiffOp> ops = buildDiffOps(aLines, bLines);
        int added = 0;
        int removed = 0;
        List<Integer> changed = new ArrayList<>();
        for (int i = 0; i < ops.size(); i++) {
            char type = ops.get(i).type();
            if (type == '+') {
                added++;
                changed.add(i);
            } else if (type == '-') {
                removed++;
                changed.add(i);
            }
        }
        res.addProperty("binary", false);
        res.addProperty("added", added);
        res.addProperty("removed", removed);
        res.addProperty("diff", renderUnified(plugin.sanitizer().toJailPath(a),
                plugin.sanitizer().toJailPath(b), ops, changed));
        return res;
    }

    public JsonObject info(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", null);
        if (path == null) throw new CreeperError(Protocol.ERR_INVALID_PARAMS, "path is required");
        Path p = conn.resolve(path);
        if (!Files.exists(p, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_NOT_FOUND, "No such file or directory: " + path);
        }
        JsonObject res = entry(p, p.getFileName().toString(), true);
        res.addProperty("path", plugin.sanitizer().toJailPath(p));
        return res;
    }

    private static String decodeUtf8(byte[] bytes) {
        for (byte b : bytes) {
            if (b == 0) return null;
        }
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
                    .toString();
        } catch (CharacterCodingException e) {
            return null;
        }
    }

    private static List<DiffOp> buildDiffOps(String[] aLines, String[] bLines) {
        int n = aLines.length;
        int m = bLines.length;
        int prefix = 0;
        while (prefix < n && prefix < m && aLines[prefix].equals(bLines[prefix])) prefix++;
        int suffix = 0;
        while (suffix < n - prefix && suffix < m - prefix
                && aLines[n - 1 - suffix].equals(bLines[m - 1 - suffix])) suffix++;
        List<DiffOp> ops = new ArrayList<>(n + m);
        for (int i = 0; i < prefix; i++) ops.add(new DiffOp(' ', aLines[i]));
        int aStart = prefix;
        int aEnd = n - suffix;
        int bStart = prefix;
        int bEnd = m - suffix;
        int an = aEnd - aStart;
        int bn = bEnd - bStart;
        if (an == 0 || bn == 0 || (long) an * bn > 2_000_000L) {
            for (int i = aStart; i < aEnd; i++) ops.add(new DiffOp('-', aLines[i]));
            for (int j = bStart; j < bEnd; j++) ops.add(new DiffOp('+', bLines[j]));
        } else {
            int[][] lcs = new int[an + 1][bn + 1];
            for (int i = an - 1; i >= 0; i--) {
                for (int j = bn - 1; j >= 0; j--) {
                    if (aLines[aStart + i].equals(bLines[bStart + j])) {
                        lcs[i][j] = lcs[i + 1][j + 1] + 1;
                    } else {
                        lcs[i][j] = Math.max(lcs[i + 1][j], lcs[i][j + 1]);
                    }
                }
            }
            int i = 0;
            int j = 0;
            while (i < an || j < bn) {
                if (i < an && j < bn && aLines[aStart + i].equals(bLines[bStart + j])) {
                    ops.add(new DiffOp(' ', aLines[aStart + i]));
                    i++;
                    j++;
                } else if (j < bn && (i == an || lcs[i][j + 1] >= lcs[i + 1][j])) {
                    ops.add(new DiffOp('+', bLines[bStart + j]));
                    j++;
                } else {
                    ops.add(new DiffOp('-', aLines[aStart + i]));
                    i++;
                }
            }
        }
        for (int i = 0; i < suffix; i++) ops.add(new DiffOp(' ', aLines[aEnd + i]));
        return ops;
    }

    private static String renderUnified(String aLabel, String bLabel, List<DiffOp> ops, List<Integer> changed) {
        List<String> out = new ArrayList<>();
        out.add("--- " + aLabel);
        out.add("+++ " + bLabel);
        if (changed.isEmpty()) return String.join("\n", out);
        int[] oldPos = new int[ops.size() + 1];
        int[] newPos = new int[ops.size() + 1];
        for (int i = 0; i < ops.size(); i++) {
            char type = ops.get(i).type();
            oldPos[i + 1] = oldPos[i] + (type == '+' ? 0 : 1);
            newPos[i + 1] = newPos[i] + (type == '-' ? 0 : 1);
        }
        List<int[]> ranges = new ArrayList<>();
        int start = Math.max(0, changed.get(0) - DIFF_CONTEXT_LINES);
        int end = Math.min(ops.size(), changed.get(0) + DIFF_CONTEXT_LINES + 1);
        for (int k = 1; k < changed.size(); k++) {
            int idx = changed.get(k);
            int nextStart = Math.max(0, idx - DIFF_CONTEXT_LINES);
            int nextEnd = Math.min(ops.size(), idx + DIFF_CONTEXT_LINES + 1);
            if (nextStart <= end) {
                end = Math.max(end, nextEnd);
            } else {
                ranges.add(new int[]{start, end});
                start = nextStart;
                end = nextEnd;
            }
        }
        ranges.add(new int[]{start, end});
        for (int[] range : ranges) {
            int from = range[0];
            int to = range[1];
            int oldCount = oldPos[to] - oldPos[from];
            int newCount = newPos[to] - newPos[from];
            int oldStart = oldCount == 0 ? oldPos[from] : oldPos[from] + 1;
            int newStart = newCount == 0 ? newPos[from] : newPos[from] + 1;
            out.add("@@ -" + oldStart + "," + oldCount + " +" + newStart + "," + newCount + " @@");
            for (int i = from; i < to; i++) {
                DiffOp op = ops.get(i);
                out.add(op.type() + op.text());
            }
        }
        return String.join("\n", out);
    }

    private JsonObject entry(Path p, String name, boolean longFormat) {
        JsonObject o = new JsonObject();
        boolean isDir = Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS);
        boolean isLink = Files.isSymbolicLink(p);
        o.addProperty("name", name);
        o.addProperty("isDir", isDir);
        o.addProperty("size", sizeOf(p));
        o.addProperty("mtime", mtimeOf(p));
        if (longFormat) {
            o.addProperty("perms", perms(p));
        }
        o.addProperty("link", isLink ? linkTarget(p) : null);
        return o;
    }

    private List<Path> listChildren(Path dir) {
        List<Path> out = new ArrayList<>();
        try (DirectoryStream<Path> ds = Files.newDirectoryStream(dir)) {
            for (Path child : ds) out.add(child);
        } catch (IOException e) {
            throw io(e);
        }
        out.sort(Comparator.comparing(a -> a.getFileName().toString()));
        return out;
    }

    private JsonArray treeChildren(Path dir, int depthLeft, int[] counter) {
        JsonArray arr = new JsonArray();
        for (Path child : listChildren(dir)) {
            if (counter[0] >= 10000) break;
            counter[0]++;
            boolean isDir = Files.isDirectory(child, LinkOption.NOFOLLOW_LINKS);
            JsonObject o = new JsonObject();
            o.addProperty("name", child.getFileName().toString());
            o.addProperty("isDir", isDir);
            if (isDir && depthLeft > 0) {
                o.add("children", treeChildren(child, depthLeft - 1, counter));
            }
            arr.add(o);
        }
        return arr;
    }

    private void deleteTree(Path dir) throws IOException {
        Files.walkFileTree(dir, new java.nio.file.SimpleFileVisitor<>() {
            @Override
            public java.nio.file.FileVisitResult visitFile(Path file, java.nio.file.attribute.BasicFileAttributes attrs) throws IOException {
                Files.delete(file);
                return java.nio.file.FileVisitResult.CONTINUE;
            }

            @Override
            public java.nio.file.FileVisitResult postVisitDirectory(Path d, IOException exc) throws IOException {
                Files.delete(d);
                return java.nio.file.FileVisitResult.CONTINUE;
            }
        });
    }

    private void copyTree(Path src, Path dst) throws IOException {
        Files.walkFileTree(src, new java.nio.file.SimpleFileVisitor<>() {
            @Override
            public java.nio.file.FileVisitResult preVisitDirectory(Path dir, java.nio.file.attribute.BasicFileAttributes attrs) throws IOException {
                Files.createDirectories(dst.resolve(src.relativize(dir)));
                return java.nio.file.FileVisitResult.CONTINUE;
            }

            @Override
            public java.nio.file.FileVisitResult visitFile(Path file, java.nio.file.attribute.BasicFileAttributes attrs) throws IOException {
                Files.copy(file, dst.resolve(src.relativize(file)),
                        StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.COPY_ATTRIBUTES);
                return java.nio.file.FileVisitResult.CONTINUE;
            }
        });
    }

    private static void requireFile(Path p) throws CreeperError {
        if (!Files.exists(p, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_NOT_FOUND, "No such file: " + p);
        }
        if (Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_IS_DIRECTORY, "Is a directory");
        }
    }

    private static long sizeOf(Path p) {
        try {
            return Files.size(p);
        } catch (IOException e) {
            return 0;
        }
    }

    private static long mtimeOf(Path p) {
        try {
            return Files.getLastModifiedTime(p, LinkOption.NOFOLLOW_LINKS).toMillis();
        } catch (IOException e) {
            return 0;
        }
    }

    private static String linkTarget(Path p) {
        try {
            return Files.readSymbolicLink(p).toString();
        } catch (IOException e) {
            return null;
        }
    }

    private static String perms(Path p) {
        char[] out = "----------".toCharArray();
        if (Files.isDirectory(p, LinkOption.NOFOLLOW_LINKS)) out[0] = 'd';
        else if (Files.isSymbolicLink(p)) out[0] = 'l';
        try {
            Set<PosixFilePermission> s = Files.getPosixFilePermissions(p, LinkOption.NOFOLLOW_LINKS);
            set(out, 1, s, PosixFilePermission.OWNER_READ, 'r');
            set(out, 2, s, PosixFilePermission.OWNER_WRITE, 'w');
            set(out, 3, s, PosixFilePermission.OWNER_EXECUTE, 'x');
            set(out, 4, s, PosixFilePermission.GROUP_READ, 'r');
            set(out, 5, s, PosixFilePermission.GROUP_WRITE, 'w');
            set(out, 6, s, PosixFilePermission.GROUP_EXECUTE, 'x');
            set(out, 7, s, PosixFilePermission.OTHERS_READ, 'r');
            set(out, 8, s, PosixFilePermission.OTHERS_WRITE, 'w');
            set(out, 9, s, PosixFilePermission.OTHERS_EXECUTE, 'x');
        } catch (IOException | UnsupportedOperationException e) {
            boolean r = Files.isReadable(p);
            boolean w = Files.isWritable(p);
            boolean x = Files.isExecutable(p);
            out[1] = out[4] = out[7] = r ? 'r' : '-';
            out[2] = out[5] = out[8] = w ? 'w' : '-';
            out[3] = out[6] = out[9] = x ? 'x' : '-';
        }
        return new String(out);
    }

    private static void set(char[] out, int idx, Set<PosixFilePermission> s, PosixFilePermission perm, char c) {
        out[idx] = s.contains(perm) ? c : '-';
    }

    private static int clamp(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    private static CreeperError io(IOException e) {
        return new CreeperError(Protocol.ERR_IO, e.getMessage() == null ? "I/O error" : e.getMessage());
    }
}
