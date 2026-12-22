package dev.demonzdevelopment.creepercli.platform;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ConsoleOutputTest {

    @TempDir
    Path tempDir;

    @Test
    void stripsLegacyHexAndAnsiFormatting() {
        String raw = "\u00A7f\u00A7a[lobby] \u00A7x\u00A71\u00A72\u00A73\u00A74\u00A75\u00A76(1): \u001B[32mWfBot\u001B[0m";
        assertEquals("[lobby] (1): WfBot", ConsoleOutput.stripFormatting(raw));
    }

    @Test
    void mergesWaterfallGlistWithoutDuplicatesOrColorCodes() {
        List<String> buffered = List.of(
                "[13:40:25] [INFO] \u00A7f\u00A7a[lobby] \u00A7e(1): \u00A7fWfBot",
                "[13:40:25] [INFO] Total players online: 1"
        );
        List<String> logFile = List.of(
                "[13:40:25] [ForkJoinPool.commonPool-worker-1/INFO]: [lobby] (1): WfBot",
                "[13:40:25] [ForkJoinPool.commonPool-worker-1/INFO]: Total players online: 1"
        );
        assertEquals(List.of(
                "[13:40:25] [INFO] [lobby] (1): WfBot",
                "[13:40:25] [INFO] Total players online: 1"
        ), ConsoleOutput.mergeLines(buffered, logFile));
    }

    @Test
    void mergesVelocityGlistWithoutDuplicates() {
        List<String> buffered = List.of(
                "[13:40:17] [INFO] 1 player is currently connected to the proxy.",
                "[13:40:17] [INFO] To view all players on servers, use /glist all."
        );
        List<String> logFile = List.of(
                "[13:40:17] [Velocity - Task Executor #0/INFO] [com.velocitypowered.proxy.console.VelocityConsole]: 1 player is currently connected to the proxy.",
                "[13:40:17] [Velocity - Task Executor #0/INFO] [com.velocitypowered.proxy.console.VelocityConsole]: To view all players on servers, use /glist all."
        );
        assertEquals(buffered, ConsoleOutput.mergeLines(buffered, logFile));
    }

    @Test
    void preservesClassicBungeeAndUnmatchedLogLinesAndRepeatedLines() {
        List<String> buffered = List.of(
                "[13:40:25] [INFO] ---",
                "[13:40:25] [INFO] ---",
                "[13:40:25] [INFO] first"
        );
        List<String> logFile = List.of(
                "[13:40:25 INFO]: ---",
                "[13:40:25 INFO]: ---",
                "[13:40:25 INFO]: ---",
                "[13:40:25 INFO]: second"
        );
        assertEquals(List.of(
                "[13:40:25] [INFO] ---",
                "[13:40:25] [INFO] ---",
                "[13:40:25] [INFO] first",
                "[13:40:25 INFO]: ---",
                "[13:40:25 INFO]: second"
        ), ConsoleOutput.mergeLines(buffered, logFile));
    }

    @Test
    void doesNotOverStripTaggedStreamMessages() {
        assertEquals("[Foo]: bar", ConsoleOutput.canonicalKey("[13:40:25] [INFO] [Foo]: bar"));
        assertEquals("[lobby] (1): WfBot", ConsoleOutput.canonicalKey("[13:40:25] [ForkJoinPool.commonPool-worker-1/INFO]: [lobby] (1): WfBot"));
        assertEquals("[lobby] (1): WfBot", ConsoleOutput.canonicalKey("[13:40:25] [INFO] \u00A7a[lobby] \u00A7e(1): WfBot"));
    }

    @Test
    void readsNewUtf8LogLinesAndHandlesTruncation() throws Exception {
        Path logFile = tempDir.resolve("latest.log");
        Files.writeString(logFile, "[12:00:00] [Server thread/INFO]: old\n", StandardCharsets.UTF_8);
        long offset = Files.size(logFile);
        Files.writeString(
                logFile,
                "[12:00:00] [Server thread/INFO]: old\n[12:00:01] [Server thread/INFO]: \u00A7acaf\u00E9 \u2713\n\n",
                StandardCharsets.UTF_8
        );
        assertEquals(
                List.of("[12:00:01] [Server thread/INFO]: caf\u00E9 \u2713"),
                ConsoleOutput.readNewLogLines(logFile.toFile(), offset, null)
        );
        Files.writeString(logFile, "tiny\n", StandardCharsets.UTF_8);
        assertTrue(ConsoleOutput.readNewLogLines(logFile.toFile(), offset, null).isEmpty());
    }
}
