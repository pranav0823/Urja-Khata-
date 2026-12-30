# Bench demo: one real meter, end to end

The prototype runs on a simulated foundry. This bench test replaces the simulated meter with a real Schneider Electric meter on a small load, so the chain "meter, Modbus, heat log, ledger" is shown working on hardware. It takes an afternoon and makes a strong 60-second clip for the demo video.

**Status:** the cycle detection in `edge/modbus_logger.py` is unit-tested. The meter reading has not been run on hardware by the author. Treat the first run as commissioning.

## What you need

| Item | Notes | About Rs |
|---|---|---|
| Schneider EasyLogic PM2220 (METSEPM2220) | Class 1, RS-485 Modbus RTU. A PM2230 also works | 18,000 to 31,000 |
| 1 current transformer, 5 A secondary (for example 30/5 A) | Or pass the load wire through several turns of a larger CT | 500 to 1,500 |
| USB to RS-485 adapter | Any FTDI or CH340 based adapter | 300 to 800 |
| A switchable single-phase load of 1 to 2 kW | A room heater or a kettle | at hand |
| Enclosure, fuse, wire | The meter needs auxiliary supply and a fused voltage input | 500 to 1,000 |

Optional: an EcoStruxure Panel Server instead of the USB adapter and this script. It then becomes the only RS-485 master and publishes the readings itself (CSV or JSON over HTTPS, or Modbus TCP). Do not run the script on the same bus.

A college electrical lab usually has a panel meter and CTs. A Schneider distributor may lend a demo unit for a hackathon.

## Safety

Mains voltage is dangerous. Wire the meter with the supply isolated, fuse the voltage inputs, never open-circuit a CT secondary while current flows, and have a lab instructor or a licensed electrician check the wiring before switching on.

## Steps

1. **Wire the meter** as a single-phase connection following the PM2200 user manual: voltage to V1 and VN through a fuse, the load's phase wire through the CT, CT secondary to I1.
2. **Set the meter** from its front panel: CT primary and secondary, and communications (address 1, 19200 baud, even parity are common defaults; note what you set).
3. **Connect RS-485:** meter D1 and D0 to the adapter's A and B. If reads fail, swap the two wires.
4. **Install and run:**
   ```bash
   pip install minimalmodbus pyserial
   python -m edge.modbus_logger --port /dev/ttyUSB0 --unit 1 --baud 19200 --parity E --on-kw 0.2 --charge-kg 500
   ```
   On Windows the port looks like `COM5`.
5. **Check the first reading** against the meter's display. If power or energy is wrong:
   - Confirm the register numbers in the PM2200 Modbus register list for your firmware and pass `--reg-power` or `--reg-energy`.
   - If energy is off by a factor of 1,000, set `--energy-scale 1` (the register reads kWh) or `0.001` (it reads Wh).
6. **Make "heats":** switch the load on for a few minutes and off again, several times. Each on-period is one cycle. Press Ctrl+C to stop. The script writes `meter_log.csv` (every reading) and `heat_log.csv` (one row per cycle).
7. **Load it into the ledger:** open the website, go to **My plant > Add data**, and choose `heat_log.csv`. Every cycle appears at once with its cost at the tariff in Setup; the drift alarm needs 6 or more days, so for a quick demo either run short cycles across a week or edit the dates of a single session.

## What to show in the video

- The meter's display and the terminal showing the same kW.
- The load switching on, the terminal following it.
- `heat_log.csv` opening in My plant > Add data, with energy per cycle and the cost at the Gujarat tariff.

Say plainly that this is a bench load, not a furnace. The point is that the data path works on the same meter family the plant kit uses.

## From the bench to a plant

| Bench | Plant kit |
|---|---|
| One PM2220 on a heater | PM2230 on the furnace feeder (50 Hz side of the converter), PM2220 on the incomer and the compressor |
| USB to RS-485 adapter, script as Modbus RTU master | EcoStruxure Panel Server as the only RS-485 master, publishing CSV or JSON over HTTPS |
| `heat_log.csv` uploaded by hand | Heats detected from the furnace meter and matched to the WhatsApp heat log |
| Nominal charge weight | Charge weight, tap temperature, slag and charge mix from the supervisor's log |
