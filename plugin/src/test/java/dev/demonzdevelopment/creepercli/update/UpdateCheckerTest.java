package dev.demonzdevelopment.creepercli.update;

import dev.demonzdevelopment.creepercli.CreeperCLIPlugin;
import dev.demonzdevelopment.creepercli.PluginConfig;
import dev.demonzdevelopment.creepercli.platform.Platform;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.util.List;
import java.util.logging.Logger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class UpdateCheckerTest {

    @Test
    void semVerHandlesPrereleaseAndBuildMetadata() {
        assertTrue(UpdateChecker.isNewerVersion("1.3.0-rc.1", "1.3.0"));
        assertTrue(UpdateChecker.isNewerVersion("1.3.0-alpha.1", "1.3.0-beta.1"));
        assertTrue(UpdateChecker.isNewerVersion("1.3.0-beta.2", "1.3.0-beta.10"));
        assertFalse(UpdateChecker.isNewerVersion("1.3.0", "1.3.0-rc.1"));
        assertFalse(UpdateChecker.isNewerVersion("1.3.0+build.1", "1.3.0+build.2"));
        assertTrue(UpdateChecker.isNewerVersion("v1.2.9", "1.3.0"));
        assertFalse(UpdateChecker.isNewerVersion("1.3.0", "invalid"));
    }

    @Test
    void detectsAllSupportedLoadersAndMcVersion() {
        Platform paper = mock(Platform.class);
        when(paper.software()).thenReturn("Paper");
        when(paper.family()).thenReturn("bukkit");
        when(paper.serverVersion()).thenReturn("26.4.1-R0.1-SNAPSHOT");
        assertEquals("paper", UpdateChecker.detectLoader(paper));
        assertEquals("26.4.1", UpdateChecker.extractMcVersion(paper));
        assertFalse(UpdateChecker.isProxyLoader("paper"));

        Platform velocity = mock(Platform.class);
        when(velocity.software()).thenReturn("Velocity");
        when(velocity.family()).thenReturn("velocity");
        assertEquals("velocity", UpdateChecker.detectLoader(velocity));
        assertTrue(UpdateChecker.isProxyLoader("velocity"));

        Platform bungee = mock(Platform.class);
        when(bungee.software()).thenReturn("BungeeCord");
        when(bungee.family()).thenReturn("bungeecord");
        assertEquals("bungeecord", UpdateChecker.detectLoader(bungee));
        assertTrue(UpdateChecker.isProxyLoader("bungeecord"));

        Platform waterfall = mock(Platform.class);
        when(waterfall.software()).thenReturn("Waterfall");
        when(waterfall.family()).thenReturn("bungeecord");
        assertEquals("waterfall", UpdateChecker.detectLoader(waterfall));
    }

    @Test
    void selectsNewerCandidateAcrossDemonzAndModrinth() {
        CreeperCLIPlugin plugin = mock(CreeperCLIPlugin.class);
        PluginConfig cfg = mock(PluginConfig.class);
        Platform platform = mock(Platform.class);
        when(cfg.updateSource()).thenReturn("auto");
        when(cfg.updateChannel()).thenReturn("stable");
        when(platform.software()).thenReturn("Paper");
        when(platform.family()).thenReturn("bukkit");
        when(platform.serverVersion()).thenReturn("26.4.1-R0.1-SNAPSHOT");
        when(plugin.cfg()).thenReturn(cfg);
        when(plugin.platform()).thenReturn(platform);
        when(plugin.version()).thenReturn("1.3.0");
        when(plugin.getLogger()).thenReturn(Logger.getLogger("UpdateCheckerTest"));

        UpdateChecker.Fetcher fetcher = (url, ua) -> {
            if (url.contains("demonz.org")) {
                assertTrue(url.contains("platform=paper"));
                assertTrue(url.contains("mc=26.4.1"));
                return "{\"latest_version\":\"1.4.0\",\"channel\":\"stable\"}";
            }
            if (url.contains("modrinth.com")) {
                assertTrue(url.contains("paper"));
                assertTrue(url.contains("26.4.1"));
                return "[{\"version_number\":\"1.5.0-beta.1\",\"version_type\":\"beta\",\"loaders\":[\"paper\"],\"game_versions\":[\"26.4.1\"]},"
                        + "{\"version_number\":\"1.3.5\",\"version_type\":\"release\",\"loaders\":[\"paper\"],\"game_versions\":[\"26.4.1\"]}]";
            }
            throw new IOException("unexpected url " + url);
        };

        UpdateChecker checker = new UpdateChecker(plugin, null, fetcher);
        checker.checkForUpdates();

        assertTrue(checker.isUpdateAvailable());
        assertEquals("1.4.0", checker.latestVersion());
        assertEquals("DemonZ", checker.latestSource());
        assertEquals("https://demonz.org/projects/creepercli", checker.latestUrl());
    }

    @Test
    void fallsBackGracefullyWhenOneSourceFails() {
        CreeperCLIPlugin plugin = mock(CreeperCLIPlugin.class);
        PluginConfig cfg = mock(PluginConfig.class);
        Platform platform = mock(Platform.class);
        when(cfg.updateSource()).thenReturn("auto");
        when(cfg.updateChannel()).thenReturn("stable");
        when(platform.software()).thenReturn("Velocity");
        when(platform.family()).thenReturn("velocity");
        when(platform.serverVersion()).thenReturn("4.4.1");
        when(plugin.cfg()).thenReturn(cfg);
        when(plugin.platform()).thenReturn(platform);
        when(plugin.version()).thenReturn("1.3.0");
        when(plugin.getLogger()).thenReturn(Logger.getLogger("UpdateCheckerTest"));

        UpdateChecker.Fetcher fetcher = (url, ua) -> {
            if (url.contains("demonz.org")) {
                assertFalse(url.contains("mc="));
                throw new IOException("timeout");
            }
            assertFalse(url.contains("game_versions="));
            return "[{\"version_number\":\"1.4.2\",\"version_type\":\"release\",\"loaders\":[\"velocity\"],\"game_versions\":[\"26.4.1\"]}]";
        };

        UpdateChecker checker = new UpdateChecker(plugin, null, fetcher);
        checker.checkForUpdates();

        assertTrue(checker.isUpdateAvailable());
        assertEquals("1.4.2", checker.latestVersion());
        assertEquals("Modrinth", checker.latestSource());
    }

    @Test
    void channelFilteringAndExplicitSourceModeWork() {
        UpdateChecker.Candidate beta = UpdateChecker.parseModrinthResponse(
                "[{\"version_number\":\"1.4.0-beta.1\",\"version_type\":\"beta\",\"loaders\":[\"paper\"],\"game_versions\":[\"26.4.1\"]}]",
                "paper", "26.4.1", "stable");
        assertNull(beta);

        UpdateChecker.Candidate allowed = UpdateChecker.parseModrinthResponse(
                "[{\"version_number\":\"1.4.0-beta.1\",\"version_type\":\"beta\",\"loaders\":[\"paper\"],\"game_versions\":[\"26.4.1\"]}]",
                "paper", "26.4.1", "beta");
        assertNotNull(allowed);
        assertEquals("1.4.0-beta.1", allowed.version());

        UpdateChecker.Candidate wrongLoader = UpdateChecker.parseModrinthResponse(
                "[{\"version_number\":\"1.4.0\",\"version_type\":\"release\",\"loaders\":[\"fabric\"],\"game_versions\":[\"26.4.1\"]}]",
                "paper", "26.4.1", "stable");
        assertNull(wrongLoader);

        assertNull(UpdateChecker.selectBestCandidate("1.4.0", List.of(allowed)));
    }
}
