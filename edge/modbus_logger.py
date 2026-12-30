"""Bench test: read one Schneider EasyLogic PM2200-series meter over Modbus RTU and
turn its load cycles into a heat-log CSV that the website's My plant > Add data screen accepts.

    pip install minimalmodbus pyserial
    python -m edge.modbus_logger --port /dev/ttyUSB0 --unit 1 --charge-kg 500

Wiring: meter RS-485 D0/D1 to a USB-RS485 adapter, with this script as the only Modbus master.
BENCH ONLY. In the plant kit the EcoStruxure Panel Server is the single RS-485 master: it reads the
meters and publishes CSV or JSON over HTTPS, or serves them over Modbus TCP. Never connect this
script to the same RS-485 bus as a Panel Server. Meter settings must match --baud and --parity.

STATUS: the cycle detection (detect_cycles, write_heat_log) is unit-tested. The meter
reading has NOT been run on hardware by the author. The register numbers below are the
ones documented for the PM2200 series; confirm them against the Modbus register list
for your meter and firmware, and override them on the command line if they differ.
"""
import argparse
import csv
import datetime as dt
import time

# Register numbers as printed in the register list (FLOAT32, two registers, big-endian words).
# The Modbus address is the register number minus 1.
REG_ACTIVE_POWER_KW = 3060       # Active power, total
REG_ENERGY_DELIVERED = 2700      # Active energy delivered (into load)


def detect_cycles(samples, on_kw, min_minutes=2.0, gap_minutes=1.0):
    """samples: list of (datetime, kW, kWh_register or None), in time order.
    A cycle is a stretch with power above on_kw, lasting at least min_minutes; dips shorter
    than gap_minutes do not end it. Energy comes from the kWh register when present,
    otherwise from integrating kW. Returns dicts with start, end and kwh."""
    cycles, cur, last_on = [], None, None
    for i, (t, kw, reg) in enumerate(samples):
        on = kw > on_kw
        if on:
            if cur is None:
                cur = dict(start=t, first=i)
            last_on = i
        elif cur is not None and (t - samples[last_on][0]).total_seconds() > gap_minutes * 60:
            cycles.append((cur["first"], last_on))
            cur = None
    if cur is not None:
        cycles.append((cur["first"], last_on))
    out = []
    for a, b in cycles:
        t0, t1 = samples[a][0], samples[b][0]
        if (t1 - t0).total_seconds() < min_minutes * 60:
            continue
        r0, r1 = samples[a][2], samples[b][2]
        if r0 is not None and r1 is not None and r1 >= r0:
            kwh = r1 - r0
        else:
            kwh = sum((samples[i + 1][0] - samples[i][0]).total_seconds() / 3600 * (samples[i][1] + samples[i + 1][1]) / 2
                      for i in range(a, b))
        out.append(dict(start=t0, end=t1, kwh=kwh))
    return out


def write_heat_log(cycles, path, charge_kg):
    """Write cycles in the website's heat-log format (required columns only)."""
    per_day = {}
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["date", "heat_no", "start_time", "end_time", "charge_kg", "furnace_kwh"])
        for c in cycles:
            d = c["start"].strftime("%Y-%m-%d")
            per_day[d] = per_day.get(d, 0) + 1
            w.writerow([d, per_day[d], c["start"].strftime("%H:%M"), c["end"].strftime("%H:%M"), charge_kg, round(c["kwh"], 3)])
    return len(cycles)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", required=True)
    ap.add_argument("--unit", type=int, default=1, help="Modbus address of the meter")
    ap.add_argument("--baud", type=int, default=19200)
    ap.add_argument("--parity", choices=["E", "N", "O"], default="E")
    ap.add_argument("--every", type=float, default=1.0, help="seconds between reads")
    ap.add_argument("--on-kw", type=float, default=0.2, help="power above this counts as a cycle")
    ap.add_argument("--charge-kg", type=float, default=500, help="nominal charge to write for each cycle")
    ap.add_argument("--energy-scale", type=float, default=0.001, help="multiply the energy register by this to get kWh (0.001 if it reads Wh)")
    ap.add_argument("--reg-power", type=int, default=REG_ACTIVE_POWER_KW)
    ap.add_argument("--reg-energy", type=int, default=REG_ENERGY_DELIVERED)
    ap.add_argument("--raw", default="meter_log.csv")
    ap.add_argument("--heats", default="heat_log.csv")
    a = ap.parse_args()

    import minimalmodbus          # imported here so the detection code has no hardware dependency
    import serial
    m = minimalmodbus.Instrument(a.port, a.unit)
    m.serial.baudrate, m.serial.bytesize, m.serial.stopbits, m.serial.timeout = a.baud, 8, 1, 1.0
    m.serial.parity = {"E": serial.PARITY_EVEN, "N": serial.PARITY_NONE, "O": serial.PARITY_ODD}[a.parity]
    read = lambda reg: m.read_float(reg - 1, functioncode=3, number_of_registers=2, byteorder=minimalmodbus.BYTEORDER_BIG)

    samples, errors = [], 0
    print("Reading the meter. Switch the bench load on and off a few times, then press Ctrl+C.")
    with open(a.raw, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["timestamp", "active_power_kw", "energy_kwh"])
        try:
            while True:
                t = dt.datetime.now()
                try:
                    kw, kwh = read(a.reg_power), read(a.reg_energy) * a.energy_scale
                    samples.append((t, kw, kwh))
                    w.writerow([t.isoformat(timespec="seconds"), round(kw, 4), round(kwh, 4)])
                    f.flush()
                    print(f"\r{t:%H:%M:%S}  {kw:8.3f} kW  {kwh:10.3f} kWh  read errors {errors}", end="")
                except (IOError, ValueError):
                    errors += 1          # CRC or timeout: counted, shown as data completeness on the dashboard
                time.sleep(a.every)
        except KeyboardInterrupt:
            pass
    n = write_heat_log(detect_cycles(samples, a.on_kw), a.heats, a.charge_kg)
    total = len(samples) + errors
    print(f"\n{len(samples)} reads, {errors} errors ({100 * len(samples) / max(total, 1):.1f}% complete). {n} cycles written to {a.heats}.")
    print("The upload view needs at least 20 cycles over 6 or more days to fit a reference period.")


if __name__ == "__main__":
    main()
