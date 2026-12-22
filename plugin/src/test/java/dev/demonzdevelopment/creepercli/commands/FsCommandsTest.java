package dev.demonzdevelopment.creepercli.commands;

import com.google.gson.JsonObject;
import dev.demonzdevelopment.creepercli.CreeperCLIPlugin;
import dev.demonzdevelopment.creepercli.CreeperError;
import dev.demonzdevelopment.creepercli.Protocol;
import dev.demonzdevelopment.creepercli.net.ClientConnection;
import dev.demonzdevelopment.creepercli.sandbox.PathSanitizer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FsCommandsTest {
    @TempDir
    Path root;

    private FsCommands commands;
    private ClientConnection connection;

    @BeforeEach
    void setUp() throws Exception {
        PathSanitizer sanitizer = new PathSanitizer(root);
        CreeperCLIPlugin plugin = mock(CreeperCLIPlugin.class);
        when(plugin.sanitizer()).thenReturn(sanitizer);
        connection = mock(ClientConnection.class);
        doAnswer(inv -> sanitizer.resolve("", inv.getArgument(0))).when(connection).resolve(any());
        commands = new FsCommands(plugin);
    }

    @Test
    void tailHandlesTrailingNewline() throws Exception {
        Files.writeString(root.resolve("log.txt"), "first\nsecond\n");
        JsonObject params = new JsonObject();
        params.addProperty("path", "/log.txt");
        params.addProperty("lines", 1);

        JsonObject result = commands.tail(connection, params);

        assertEquals(1, result.getAsJsonArray("lines").size());
        assertEquals("second", result.getAsJsonArray("lines").get(0).getAsString());
        assertTrue(result.get("truncated").getAsBoolean());
    }

    @Test
    void recursiveCopyRejectsDestinationInsideSource() throws Exception {
        Files.createDirectories(root.resolve("source"));
        Files.writeString(root.resolve("source/a.txt"), "a");
        JsonObject params = new JsonObject();
        params.addProperty("src", "/source");
        params.addProperty("dst", "/source/nested");
        params.addProperty("recursive", true);

        CreeperError error = assertThrows(CreeperError.class, () -> commands.cp(connection, params));
        assertEquals(Protocol.ERR_INVALID_PARAMS, error.code());
    }

    @Test
    void hashReturnsSha256AndSize() throws Exception {
        Files.writeString(root.resolve("hello.txt"), "hello");
        JsonObject params = new JsonObject();
        params.addProperty("path", "/hello.txt");

        JsonObject result = commands.hash(connection, params);

        assertEquals("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824", result.get("sha256").getAsString());
        assertEquals(5, result.get("size").getAsLong());
        assertEquals("/hello.txt", result.get("path").getAsString());
    }

    @Test
    void hashRejectsDirectory() throws Exception {
        Files.createDirectories(root.resolve("dir"));
        JsonObject params = new JsonObject();
        params.addProperty("path", "/dir");

        CreeperError error = assertThrows(CreeperError.class, () -> commands.hash(connection, params));
        assertEquals(Protocol.ERR_IS_DIRECTORY, error.code());
    }

    @Test
    void duSumsNestedFilesAndDirectories() throws Exception {
        Files.createDirectories(root.resolve("data/nested"));
        Files.write(root.resolve("data/a.bin"), new byte[10]);
        Files.write(root.resolve("data/nested/b.bin"), new byte[20]);
        JsonObject params = new JsonObject();
        params.addProperty("path", "/data");

        JsonObject result = commands.du(connection, params);

        assertEquals(30, result.get("bytes").getAsLong());
        assertEquals(2, result.get("files").getAsInt());
        assertEquals(1, result.get("directories").getAsInt());
        assertEquals(false, result.get("truncated").getAsBoolean());
    }

    @Test
    void diffReportsChangedLines() throws Exception {
        Files.writeString(root.resolve("a.txt"), "one\ntwo\nthree\n");
        Files.writeString(root.resolve("b.txt"), "one\nchanged\nthree\nfour\n");
        JsonObject params = new JsonObject();
        params.addProperty("a", "/a.txt");
        params.addProperty("b", "/b.txt");

        JsonObject result = commands.diff(connection, params);

        assertEquals(false, result.get("identical").getAsBoolean());
        assertEquals(false, result.get("binary").getAsBoolean());
        assertEquals(2, result.get("added").getAsInt());
        assertEquals(1, result.get("removed").getAsInt());
        String diff = result.get("diff").getAsString();
        assertTrue(diff.contains("-two"));
        assertTrue(diff.contains("+changed"));
        assertTrue(diff.contains("+four"));
    }

    @Test
    void diffIdenticalFilesShortCircuits() throws Exception {
        Files.writeString(root.resolve("same1.txt"), "same\n");
        Files.writeString(root.resolve("same2.txt"), "same\n");
        JsonObject params = new JsonObject();
        params.addProperty("a", "/same1.txt");
        params.addProperty("b", "/same2.txt");

        JsonObject result = commands.diff(connection, params);

        assertTrue(result.get("identical").getAsBoolean());
        assertEquals("", result.get("diff").getAsString());
    }

    @Test
    void diffDetectsBinaryFiles() throws Exception {
        Files.write(root.resolve("bin1.dat"), new byte[]{1, 0, 2});
        Files.write(root.resolve("bin2.dat"), new byte[]{1, 0, 3});
        JsonObject params = new JsonObject();
        params.addProperty("a", "/bin1.dat");
        params.addProperty("b", "/bin2.dat");

        JsonObject result = commands.diff(connection, params);

        assertTrue(result.get("binary").getAsBoolean());
        assertEquals("", result.get("diff").getAsString());
    }

    @Test
    void diffNormalizesCrlfLineEndings() throws Exception {
        Files.writeString(root.resolve("win.txt"), "one\r\ntwo\r\n");
        Files.writeString(root.resolve("unix.txt"), "one\nthree\n");
        JsonObject params = new JsonObject();
        params.addProperty("a", "/win.txt");
        params.addProperty("b", "/unix.txt");

        JsonObject result = commands.diff(connection, params);

        String diff = result.get("diff").getAsString();
        assertTrue(diff.contains("-two"));
        assertTrue(diff.contains("+three"));
        assertTrue(!diff.contains("\r"));
    }
}
