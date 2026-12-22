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

class MonitorCommandsTest {

    @TempDir
    Path root;

    private MonitorCommands commands;
    private ClientConnection connection;

    @BeforeEach
    void setUp() throws Exception {
        PathSanitizer sanitizer = new PathSanitizer(root);
        CreeperCLIPlugin plugin = mock(CreeperCLIPlugin.class);
        when(plugin.sanitizer()).thenReturn(sanitizer);
        connection = mock(ClientConnection.class);
        doAnswer(inv -> sanitizer.resolve("", inv.getArgument(0))).when(connection).resolve(any());
        commands = new MonitorCommands(plugin);
    }

    @Test
    void diskReportsFileStoreUsage() throws Exception {
        Files.writeString(root.resolve("file.txt"), "data");
        JsonObject params = new JsonObject();
        params.addProperty("path", "/file.txt");

        JsonObject result = commands.disk(connection, params);

        assertEquals("/file.txt", result.get("path").getAsString());
        assertTrue(result.get("total").getAsLong() > 0);
        assertTrue(result.get("usable").getAsLong() >= 0);
        long total = result.get("total").getAsLong();
        long usable = result.get("usable").getAsLong();
        assertEquals(total - usable, result.get("used").getAsLong());
        assertTrue(result.has("percentUsed"));
        assertTrue(result.has("fileStore"));
    }

    @Test
    void diskRejectsMissingPath() {
        JsonObject params = new JsonObject();
        params.addProperty("path", "/missing");

        CreeperError error = assertThrows(CreeperError.class, () -> commands.disk(connection, params));
        assertEquals(Protocol.ERR_NOT_FOUND, error.code());
    }
}
