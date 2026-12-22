package dev.demonzdevelopment.creepercli.platform;

import java.nio.file.Path;
import java.util.List;
import java.util.logging.Logger;

public interface Platform {
    record PlayerInfo(
            String name,
            String uuid,
            String displayName,
            String world,
            String server,
            String gameMode,
            int ping
    ) {
    }

    String family();

    String software();

    String serverVersion();

    Logger logger();

    Path dataFolder();

    boolean tickLoopSupported();

    AutoCloseable startTickSampler(Runnable onTick);

    dev.demonzdevelopment.creepercli.platform.ConsoleBridge consoleBridge(dev.demonzdevelopment.creepercli.CreeperCLIPlugin core);

    default List<PlayerInfo> onlinePlayers() {
        return List.of();
    }

    default int maxPlayers() {
        return 0;
    }
}
