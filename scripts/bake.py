#!/usr/bin/env python3
"""Turn raw OpenStreetMap and Open-Meteo downloads into the two files the app loads.
Local coordinates: metres, x = east, y = north, origin = centre of the bounding box."""
import json, math, re, collections
S, W, N, E = 40.7215, -73.9925, 40.7290, -73.9810
LAT0, LON0 = (S + N) / 2, (W + E) / 2
KY, KX = 110574.0, 111320.0 * math.cos(math.radians(LAT0))
xy = lambda p: [round((p["lon"] - LON0) * KX, 1), round((p["lat"] - LAT0) * KY, 1)]
els = json.load(open("raw/osm.json"))["elements"]

def metres(t):
    m = re.match(r"[\d.]+", t.get("height", ""))
    if m: return float(m[0])
    if re.match(r"\d", t.get("building:levels", "")): return float(re.match(r"[\d.]+", t["building:levels"])[0]) * 3.3
    return None

buildings, guessed = [], 0
for e in els:
    if "building" not in e["tags"] or len(e["geometry"]) < 4: continue
    h = metres(e["tags"])
    if h is None: h, guessed = 15.0, guessed + 1
    buildings.append({"h": round(h, 1), "p": [xy(p) for p in e["geometry"][:-1]]})

ways = [e for e in els if e["tags"].get("highway") in ("footway", "pedestrian", "path", "steps")]
for w in ways: w["nodes"] = [(p["lat"], p["lon"]) for p in w["geometry"]]  # shared OSM nodes have identical coordinates
adj = collections.defaultdict(set)
inside = lambda n: S <= n[0] <= N and W <= n[1] <= E
for w in ways:
    for a, b in zip(w["nodes"], w["nodes"][1:]):
        if inside(a) and inside(b): adj[a].add(b); adj[b].add(a)
seen, best = set(), set()
for n in adj:
    if n in seen: continue
    comp, stack = {n}, [n]
    while stack:
        for m in adj[stack.pop()]:
            if m not in comp: comp.add(m); stack.append(m)
    seen |= comp
    if len(comp) > len(best): best = comp
pos = {n: xy(p) for w in ways for n, p in zip(w["nodes"], w["geometry"])}
ids = {n: i for i, n in enumerate(sorted(best))}
KIND = {"crossing": "crossing", "traffic_island": "crossing"}
edges, done = [], set()
for w in ways:
    for a, b in zip(w["nodes"], w["nodes"][1:]):
        k = (min(a, b), max(a, b))
        if a in ids and b in ids and a != b and k not in done:
            done.add(k); edges.append([ids[a], ids[b], KIND.get(w["tags"].get("footway"), "walk")])
roads = [{"k": e["tags"]["highway"], "n": e["tags"].get("name", ""), "p": [xy(p) for p in e["geometry"]]}
         for e in els if e["tags"].get("highway") in ("primary", "secondary", "tertiary", "residential", "living_street", "primary_link")]
json.dump({"origin": {"lat": LAT0, "lon": LON0}, "bounds": [xy({"lon": W, "lat": S}), xy({"lon": E, "lat": N})],
           "buildings": buildings, "nodes": [pos[n] for n in ids], "edges": edges, "roads": roads,
           "attribution": "© OpenStreetMap contributors (ODbL)"}, open("public/data/city.json", "w"), separators=(",", ":"))

h = json.load(open("raw/weather.json"))["hourly"]
i, j = h["time"].index("2026-02-22T00:00"), h["time"].index("2026-02-28T00:00")
json.dump({"timezone": "America/New_York", "utcOffsetHours": -5, "start": h["time"][i],
           "tempC": h["temperature_2m"][i:j], "snowCm": h["snowfall"][i:j], "cloud": h["cloud_cover"][i:j],
           "dni": h["direct_normal_irradiance"][i:j], "dhi": h["diffuse_radiation"][i:j], "windKmh": h["wind_speed_10m"][i:j],
           "attribution": "Weather data by Open-Meteo.com (CC BY 4.0), historical archive"}, open("public/data/weather.json", "w"), separators=(",", ":"))
L = sum(math.dist(pos[a], pos[b]) for a, b in [(u, v) for u in best for v in adj[u] if u < v])
print(f"buildings {len(buildings)} (height guessed {guessed}), nodes {len(ids)} of {len(adj)}, edges {len(edges)}, {L/1000:.1f} km of walkway, roads {len(roads)}, hours {j-i}")
