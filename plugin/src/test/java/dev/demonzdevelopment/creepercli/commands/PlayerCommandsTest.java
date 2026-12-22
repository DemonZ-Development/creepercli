package dev.demonzdevelopment.creepercli.commands;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.demonzdevelopment.creepercli.CreeperCLIPlugin;
import dev.demonzdevelopment.creepercli.platform.Platform;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PlayerCommandsTest {

    @Test
    void playersSerializesPlatformPlayerInfo() {
        Platform platform = mock(Platform.class);
        when(platform.software()).thenReturn("Paper");
        when(platform.maxPlayers()).thenReturn(20);
        when(platform.onlinePlayers()).thenReturn(List.of(
                new Platform.PlayerInfo("Alex", "uuid-1", "Alex", "world", null, "SURVIVAL", 42),
                new Platform.PlayerInfo("Steve", "uuid-2", "Steve", "world_nether", null, "CREATIVE", 130)
        ));
        CreeperCLIPlugin plugin = mock(CreeperCLIPlugin.class);
        when(plugin.platform()).thenReturn(platform);

        JsonObject res = new PlayerCommands(plugin).players(null);

        assertEquals(2, res.get("count").getAsInt());
        assertEquals(20, res.get("max").getAsInt());
        assertEquals("Paper", res.get("software").getAsString());
        JsonArray players = res.getAsJsonArray("players");
        JsonObject first = players.get(0).getAsJsonObject();
        assertEquals("Alex", first.get("name").getAsString());
        assertEquals("uuid-1", first.get("uuid").getAsString());
        assertEquals("world", first.get("world").getAsString());
        assertEquals("SURVIVAL", first.get("gameMode").getAsString());
        assertEquals(42, first.get("ping").getAsInt());
        assertEquals("CREATIVE", players.get(1).getAsJsonObject().get("gameMode").getAsString());
    }

    @Test
    void playersHandlesEmptyServer() {
        Platform platform = mock(Platform.class);
        when(platform.onlinePlayers()).thenReturn(List.of());
        CreeperCLIPlugin plugin = mock(CreeperCLIPlugin.class);
        when(plugin.platform()).thenReturn(platform);

        JsonObject res = new PlayerCommands(plugin).players(null);

        assertEquals(0, res.get("count").getAsInt());
        assertEquals(0, res.getAsJsonArray("players").size());
    }
}
