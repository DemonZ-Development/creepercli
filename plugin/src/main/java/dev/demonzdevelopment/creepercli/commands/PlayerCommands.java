package dev.demonzdevelopment.creepercli.commands;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.demonzdevelopment.creepercli.CreeperCLIPlugin;
import dev.demonzdevelopment.creepercli.net.ClientConnection;
import dev.demonzdevelopment.creepercli.platform.Platform;

public final class PlayerCommands {
    private final CreeperCLIPlugin plugin;

    public PlayerCommands(CreeperCLIPlugin plugin) {
        this.plugin = plugin;
    }

    public JsonObject players(ClientConnection conn) {
        Platform platform = plugin.platform();
        JsonArray players = new JsonArray();
        if (platform != null) {
            for (Platform.PlayerInfo info : platform.onlinePlayers()) {
                JsonObject entry = new JsonObject();
                entry.addProperty("name", info.name());
                entry.addProperty("uuid", info.uuid());
                entry.addProperty("displayName", info.displayName());
                entry.addProperty("world", info.world());
                entry.addProperty("server", info.server());
                entry.addProperty("gameMode", info.gameMode());
                entry.addProperty("ping", info.ping());
                players.add(entry);
            }
        }
        JsonObject res = new JsonObject();
        res.add("players", players);
        res.addProperty("count", players.size());
        res.addProperty("max", platform == null ? 0 : platform.maxPlayers());
        res.addProperty("software", platform == null ? null : platform.software());
        return res;
    }
}
