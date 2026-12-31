import urllib.request, json, time
def q(s):
    for k in range(4):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request("https://overpass-api.de/api/interpreter",data=s.encode(),headers={"User-Agent":"RepereMaps/1.0 (contact@reperemaps.com)"}),timeout=80).read())["elements"]
        except Exception as e: print("LL essai",e,flush=True); time.sleep(20)
    return []
B="[out:json][timeout:60][bbox:5.2,-4.2,5.5,-3.8];"
for e in q(B+'(nwr["name"~"march.*treich|treichville.*march",i];nwr["amenity"="marketplace"][!"name"](5.29,-4.03,5.32,-3.99);nwr["alt_name"]["amenity"];relation["amenity"]["name"];relation["shop"]["name"];relation["leisure"]["name"];);out center tags;'):
    t=e["tags"]; c=e.get("center",e); print("LL",e["type"],e["id"],round(c.get("lat",0),4),round(c.get("lon",0),4),{k:v for k,v in t.items() if k in("name","alt_name","amenity","shop","leisure","building","landuse","official_name")},flush=True)
