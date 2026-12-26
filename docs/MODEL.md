# Ice model

State per sample, in mm of water equivalent: `ice`, `film` (meltwater still on the pavement).

Each step of `dt` seconds, with air temperature T (°C), wind v (m/s), cloud fraction c, direct normal irradiance DNI, diffuse irradiance DHI:

```
alpha     = 0.60 - 0.35 * min(1, ice / 3 mm)                     packed snow reflects, thin ice shows dark pavement
absorbed  = alpha * ( lit * DNI * sin(altitude) + sky * DHI )     W/m²
turbulent = (6 + 4 * v_street) * (T - 0)                          v_street = 0.35 * v
longwave  = -(70 - 55 * c) * sky                                  net loss to a clear sky
Q = absorbed + turbulent + longwave
```

- Q > 0: melt = Q * dt / 334000 mm, limited by `ice`. 35% of the melt stays as `film`, the rest drains.
- Q < 0: `film` refreezes at -Q * dt / 334000 mm. This is the black ice that comes back after sunset.
- `film` also evaporates and drains: film *= exp(-dt / 5400) while Q > 0.
- Snow: people shovel. Each cm of fresh snow adds 0.25 mm of packed residue, capped at 6 mm.
- `sky` is the visible fraction of the sky, from 16 azimuths marched to 60 m.
- `lit` is 1 when a ray towards the sun clears every roof.

The coefficients are ordinary textbook magnitudes for a surface at 0 °C. They were chosen, not fitted to sidewalk measurements. Salt, footprints, trees, snow piles and sidewalk sheds are not modelled.
