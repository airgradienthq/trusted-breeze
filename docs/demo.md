# Sample Data Source App

You can run the demo with the defaults or [configure it](#configure-the-demo) before launch. Run this command from the repository root.

```sh
docker compose -f demo/compose.demo.yml up --build --attach data-source-app
```

The [Sample Data Source App](../demo/data-source-app) uses a temporary PostgreSQL database with PostGIS. Compose runs the Trusted Breeze migrations and starts the worker automatically.

By default, the app generates 72 hours of readings for 30 locations (25,920 readings), then sends the first live batch immediately and another every five minutes. The terminal shows how many readings Trusted Breeze flags in each batch.

In historical mode, the Sample Data Source App exits after reporting the results. Trusted Breeze and PostgreSQL keep running.

In the default realtime demo, location 1 varies normally for 24 hours, then reports 18 µg/m³ for 48 hours. Those 576 identical readings establish the history for the first live check. The worker can flag the first live reading as stuck even when the history summary shows zero stuck readings flagged.

This example requires at least 48 hours of history, at least 24 samples in that window, and an anomaly rate high enough to cover the sequence at one location.

## Stop and clean up

Press **Ctrl+C** in the terminal running the demo. Stopping PostgreSQL clears the temporary sample data.

To remove the demo containers, network and volumes, run the following command from the repository root. You can also run it from a second terminal to stop and clean up the demo in one step.

```sh
docker compose -f demo/compose.demo.yml down --volumes
```

## Configure the demo

Edit [`demo/config.yml`](../demo/config.yml) before launch. The Sample Data Source App reads the file at startup. To apply changes during a run, press **Ctrl+C** and rerun the [demo command](#sample-data-source-app).

For a short live run, set `simulation.historyHours` to `0.1` and `simulation.intervalSeconds` to `5`. This generates six minutes of history followed by a batch every five seconds.

| Setting | Default | What it controls |
| --- | --- | --- |
| `simulation.mode` | `realtime` | `historical` generates one dataset. `realtime` continues with live readings. |
| `simulation.locations` | `30` | Number of simulated locations. |
| `simulation.historyHours` | `72` | Length of the initial history in hours. Fractional hours are supported. |
| `simulation.intervalSeconds` | `300` | Time between readings in both history and live batches. |
| `simulation.seed` | `42` | Reuse the seed and settings to reproduce the same sequence of values. |
| `anomalies.scenario` | `mixed` | Choose `normal`, `spikes`, `stuck`, `spatial`, `missing` or `mixed`. |
| `anomalies.rate` | `0.05` | Target fraction of injected anomalies, from 0 to 1. The normal scenario ignores this setting. |

The history summary compares injected scenarios with actual flags. Missing values receive no outlier flag, and the stuck-value check needs at least 24 prior readings by default.
