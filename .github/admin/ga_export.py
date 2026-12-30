# Берёт статистику из Google Analytics Data API и пишет data.json рядом. Запускает GitHub Actions, токен в GA_TOKEN.
import json, datetime, os, pathlib, urllib.request
P="properties/568567110"; START="2026-12-09"
now=datetime.datetime.utcnow()+datetime.timedelta(hours=6)
R=[{"startDate":"today","endDate":"today","name":"d1"},{"startDate":"6daysAgo","endDate":"today","name":"d7"},{"startDate":"29daysAgo","endDate":"today","name":"d30"},{"startDate":START,"endDate":"today","name":"all"}]
T=["activeUsers","newUsers","sessions","screenPageViews","averageSessionDuration","engagementRate"]
# Эржан 30.12.2026: заходы из Кыргызстана в отчётах не показывать.
NOKG={"notExpression":{"filter":{"fieldName":"country","stringFilter":{"value":"Kyrgyzstan"}}}}
def rep(dims,mets,ranges,**k):
    f=k.pop("dimensionFilter",None); k["dimensionFilter"]={"andGroup":{"expressions":[NOKG,f]}} if f else NOKG
    body=dict(dateRanges=ranges,dimensions=[{"name":d} for d in dims],metrics=[{"name":m} for m in mets],limit=2000,**k)
    q=urllib.request.Request(f"https://analyticsdata.googleapis.com/v1beta/{P}:runReport",json.dumps(body).encode(),{"Authorization":"Bearer "+os.environ["GA_TOKEN"],"Content-Type":"application/json"})
    x=json.load(urllib.request.urlopen(q,timeout=60))
    return [([v["value"] for v in w.get("dimensionValues",[])],[float(v["value"]) for v in w["metricValues"]]) for w in x.get("rows",[])]
n=lambda v: int(v) if v==int(v) else round(v,3)
out={"updated":now.strftime("%Y-%m-%dT%H:%M"),"start":START,"p":{k["name"]:{} for k in R}}
for d,m in rep([],T,R): out["p"][d[-1]]["tot"]=[n(v) for v in m]
for k,a,b in (("d7","13daysAgo","7daysAgo"),("d30","59daysAgo","30daysAgo")):
    q=rep([],T,[{"startDate":a,"endDate":b}]); q and out["p"][k].update(prev=[n(v) for v in q[0][1]])
D={"country":["country"],"city":["city","country"],"device":["deviceCategory"],"os":["operatingSystem"],"browser":["browser"],"source":["sessionSource","sessionMedium"],"page":["pagePath"],"lang":["language"]}
for k,d in D.items():
    met=["activeUsers","screenPageViews"] if k=="page" else ["activeUsers","sessions"]
    for dv,m in rep(d,met,R):
        if m[1]>0: out["p"][dv[-1]].setdefault(k,[]).append(dv[:-1]+[n(v) for v in m])
for p in out["p"].values():
    if "city" in p: p["city"]=[c for c in p["city"] if c[0] not in("","(not set)")][:12]
out["daily"]=sorted([d[0]]+[n(v) for v in m] for d,m in rep(["date"],["activeUsers","sessions","screenPageViews"],[R[3]]))
out["clicks"]=[[d[1]]+[n(m[0])] for d,m in rep(["eventName","linkUrl"],["eventCount"],[R[3]],dimensionFilter={"filter":{"fieldName":"eventName","stringFilter":{"value":"click"}}})]
if out["p"]["d30"]==out["p"]["all"]: out["p"]["d30"]="all"
(pathlib.Path(__file__).parent/"data.json").write_text(json.dumps(out,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
