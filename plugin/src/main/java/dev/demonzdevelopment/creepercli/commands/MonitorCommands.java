

package dev.demonzdevelopment.creepercli.commands;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.demonzdevelopment.creepercli.CreeperCLIPlugin;
import dev.demonzdevelopment.creepercli.CreeperError;
import dev.demonzdevelopment.creepercli.Json;
import dev.demonzdevelopment.creepercli.Protocol;
import dev.demonzdevelopment.creepercli.net.ClientConnection;

import java.io.IOException;
import java.nio.file.FileStore;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;

public final class MonitorCommands {
    private final CreeperCLIPlugin plugin;

    public MonitorCommands(CreeperCLIPlugin plugin) {
        this.plugin = plugin;
    }

    public JsonObject stats(ClientConnection conn) {
        return plugin.stats().collect();
    }

    public JsonObject tps(ClientConnection conn) {
        return plugin.tps().snapshot();
    }

    public JsonObject disk(ClientConnection conn, JsonObject params) throws CreeperError {
        String path = Json.opt(params, "path", ".");
        Path p = conn.resolve(path);
        if (!Files.exists(p, LinkOption.NOFOLLOW_LINKS)) {
            throw new CreeperError(Protocol.ERR_NOT_FOUND, "No such file or directory: " + path);
        }
        try {
            FileStore store = Files.getFileStore(p);
            long total = store.getTotalSpace();
            long usable = store.getUsableSpace();
            long used = total - usable;
            JsonObject res = new JsonObject();
            res.addProperty("path", plugin.sanitizer().toJailPath(p));
            res.addProperty("total", total);
            res.addProperty("usable", usable);
            res.addProperty("used", used);
            res.addProperty("percentUsed", total > 0 ? used * 100.0 / total : 0.0);
            res.addProperty("fileStore", store.type());
            return res;
        } catch (IOException e) {
            throw new CreeperError(Protocol.ERR_IO, e.getMessage() == null ? "I/O error" : e.getMessage());
        }
    }

    public JsonObject top(ClientConnection conn) {
        JsonObject res = new JsonObject();
        res.add("stats", stats(conn));
        res.add("tps", tps(conn));
        return res;
    }

    public JsonObject logStart(ClientConnection conn, JsonObject params) throws CreeperError {
        String grep = Json.opt(params, "grep", null);
        plugin.logs().subscribe(conn, grep);
        JsonObject res = new JsonObject();
        res.addProperty("grep", grep);
        JsonArray buffer = new JsonArray();
        for (String line : plugin.logs().buffer()) buffer.add(line);
        res.add("buffer", buffer);
        res.addProperty("subscribers", plugin.logs().subscriberCount());
        return res;
    }

    public JsonObject logStop(ClientConnection conn) {
        plugin.logs().unsubscribe(conn);
        JsonObject res = Json.ok();
        res.addProperty("subscribers", plugin.logs().subscriberCount());
        return res;
    }
}
