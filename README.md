# TurbineWatch

A wind farm you can watch go wrong. Six turbines at Kelmarsh in England stand on a 3D hill, turning at their recorded speeds. Models learn how warm each part should run for the load and weather in 2019, then watch 2020. When a part stays too hot, its turbine lights up. Click it to see the drive train and the sensor readings behind the alert.

![Turbine 4 lit up with its rear generator bearing running hot](docs/alert.png)

## Run it

With Docker (app, TimescaleDB and Grafana):

```
docker compose up --build
```

The app is on http://localhost:8000 and the Grafana dashboard on http://localhost:3000.

Without Docker, the app reads the files in `recordings/` directly (Python 3.10 or newer, Node 22):

```
pip install -r requirements.txt
cd web && npm ci && npm run build && cd ..
uvicorn turbinewatch.server:app
```

## What the models found

Trained on 2019 and run over 2020, the rule (three producing days in a row, more than 4 °C and three standard deviations above expected) raised 6 alerts, all on rear generator bearings. The largest ran 19 °C over on turbine 4 at the end of August.

None of them was followed within 30 days by a forced outage entry naming the same part. The only repeated part faults in the 2020 log were generator fan overloads, and no alert came before those. So these are readings worth a technician's look. They are not proven predictions, and they could be a faulty sensor.

## How it works

- One gradient boosted regression (scikit-learn) per turbine for each of eight temperatures, from power, wind, rotor speed and outside temperature, with 1 and 6 hour averages.
- Every fifth week of 2019 is held out to measure each model's usual error, which sets the alert line.
- The replay is four weeks of real 10 minute readings around the largest alert.

To rebuild `recordings/`, download the 2019 and 2020 SCADA zips from [Zenodo record 16807551](https://zenodo.org/records/16807551) and run:

```
python -m turbinewatch.build Kelmarsh_SCADA_2019_3085.zip Kelmarsh_SCADA_2020_3086.zip
```

## Limits

- The 2019 training year is assumed healthy. A fault already present then would be learned as normal.
- A temperature alone cannot tell a failing bearing from a failing sensor.
- The hill is drawn steeper than it is, and the turbines larger, so they can be read on screen.
- The dashboard passwords in `docker-compose.yml` are for a local demo only.

## Data

Kelmarsh wind farm data, Cubico Sustainable Investments Ltd, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The files in `recordings/` are a subset and summary of it.

## Tests

```
pip install -r requirements-dev.txt
pytest
cd web && npm test
```
