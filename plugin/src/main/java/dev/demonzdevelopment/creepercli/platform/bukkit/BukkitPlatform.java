

package dev.demonzdevelopment.creepercli.platform.bukkit;

import dev.demonzdevelopment.creepercli.CreeperCLIPlugin;
import dev.demonzdevelopment.creepercli.platform.ConsoleBridge;
import dev.demonzdevelopment.creepercli.platform.Platform;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.World;
import org.bukkit.entity.Player;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.TimeUnit;
import java.util.logging.Logger;


public final class BukkitPlatform implements Platform {
    private final BukkitLoader loader;

    public BukkitPlatform(BukkitLoader loader) {
        this.loader = loader;
    }

    @Override
    public String family() {
        return "bukkit";
    }

    @Override
    public String software() {
        return Bukkit.getName();
    }

    @Override
    public String serverVersion() {
        return Bukkit.getBukkitVersion();
    }

    @Override
    public Logger logger() {
        return Bukkit.getLogger();
    }

    @Override
    public Path dataFolder() {
        return loader.getDataFolder().toPath();
    }

    @Override
    public boolean tickLoopSupported() {
        return true;
    }

    @Override
    public AutoCloseable startTickSampler(Runnable onTick) {
        int taskId = Bukkit.getScheduler()
                .runTaskTimer(loader, onTick, 1L, 1L).getTaskId();
        return () -> Bukkit.getScheduler().cancelTask(taskId);
    }

    @Override
    public ConsoleBridge consoleBridge(CreeperCLIPlugin core) {
        return new BukkitConsoleBridge(loader, core);
    }

    @Override
    public List<PlayerInfo> onlinePlayers() {
        List<PlayerInfo> result = runOnMainThread(() -> {
            List<PlayerInfo> out = new ArrayList<>();
            for (Player player : Bukkit.getOnlinePlayers()) {
                World world = player.getWorld();
                GameMode mode = player.getGameMode();
                out.add(new PlayerInfo(
                        player.getName(),
                        player.getUniqueId().toString(),
                        player.getDisplayName(),
                        world == null ? null : world.getName(),
                        null,
                        mode == null ? null : mode.name(),
                        player.getPing()
                ));
            }
            out.sort(Comparator.comparing(PlayerInfo::name, String.CASE_INSENSITIVE_ORDER));
            return out;
        });
        return result == null ? List.of() : result;
    }

    @Override
    public int maxPlayers() {
        Integer result = runOnMainThread(Bukkit::getMaxPlayers);
        return result == null ? 0 : result;
    }

    private <T> T runOnMainThread(Callable<T> task) {
        try {
            if (Bukkit.isPrimaryThread()) {
                return task.call();
            }
            return Bukkit.getScheduler().callSyncMethod(loader, task).get(3, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        } catch (Exception e) {
            return null;
        }
    }
}
