

package dev.demonzdevelopment.creepercli.platform.bungee;

import dev.demonzdevelopment.creepercli.CreeperCLIPlugin;
import dev.demonzdevelopment.creepercli.platform.ConsoleBridge;
import dev.demonzdevelopment.creepercli.platform.Platform;
import net.md_5.bungee.api.ProxyServer;
import net.md_5.bungee.api.connection.ProxiedPlayer;
import net.md_5.bungee.api.connection.Server;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.logging.Logger;


public final class BungeePlatform implements Platform {
    private final BungeeLoader loader;

    public BungeePlatform(BungeeLoader loader) {
        this.loader = loader;
    }

    @Override
    public String family() {
        return "bungeecord";
    }

    @Override
    public String software() {
        try {
            Class.forName("io.github.waterfallmc.waterfall.conf.WaterfallConfiguration");
            return "Waterfall";
        } catch (ClassNotFoundException | LinkageError ignored) {
            return ProxyServer.getInstance().getName();
        }
    }

    @Override
    public String serverVersion() {
        return ProxyServer.getInstance().getVersion();
    }

    @Override
    public Logger logger() {
        return ProxyServer.getInstance().getLogger();
    }

    @Override
    public Path dataFolder() {
        return loader.getDataFolder().toPath();
    }

    @Override
    public boolean tickLoopSupported() {
        return false;
    }

    @Override
    public AutoCloseable startTickSampler(Runnable onTick) {
        return null;
    }

    @Override
    public ConsoleBridge consoleBridge(CreeperCLIPlugin core) {
        return new BungeeConsoleBridge(core);
    }

    @Override
    public List<PlayerInfo> onlinePlayers() {
        List<PlayerInfo> out = new ArrayList<>();
        for (ProxiedPlayer player : ProxyServer.getInstance().getPlayers()) {
            Server server = player.getServer();
            String serverName = server == null || server.getInfo() == null ? null : server.getInfo().getName();
            out.add(new PlayerInfo(
                    player.getName(),
                    player.getUniqueId().toString(),
                    player.getDisplayName(),
                    null,
                    serverName,
                    null,
                    player.getPing()
            ));
        }
        out.sort(Comparator.comparing(PlayerInfo::name, String.CASE_INSENSITIVE_ORDER));
        return out;
    }

    @Override
    public int maxPlayers() {
        return ProxyServer.getInstance().getConfig().getPlayerLimit();
    }
}
