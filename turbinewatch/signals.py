"""The signals used from the Kelmarsh exports, under short names."""

TIME = "# Date and time"
# Operating conditions the temperature models are allowed to see.
CONDITIONS = {
    "Power (kW)": "power",
    "Wind speed (m/s)": "wind",
    "Rotor speed (RPM)": "rotor_rpm",
    "Nacelle ambient temperature (°C)": "outside_temp",
}
EXTRA = {"Nacelle position (°)": "heading"}
# One normal-behaviour model per turbine for each of these.
TEMPERATURES = {
    "Front bearing temperature (°C)": "main_bearing_front",
    "Rear bearing temperature (°C)": "main_bearing_rear",
    "Gear oil temperature (°C)": "gear_oil",
    "Gear oil inlet temperature (°C)": "gear_oil_inlet",
    "Generator bearing front temperature (°C)": "generator_bearing_front",
    "Generator bearing rear temperature (°C)": "generator_bearing_rear",
    "Stator temperature 1 (°C)": "stator",
    "Transformer temperature (°C)": "transformer",
}
COLUMNS = {**CONDITIONS, **EXTRA, **TEMPERATURES}
