import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {imageBase,imageRoutes,platformBase,platformRoutes} from "../src/shared/public-api-routes.ts";
const directory=process.argv[2];
if(!directory)throw Error("Pass <api-repo>/docs/v2.4");
const files=["Image2CAD_API_v2.4.openapi.json","Text2CAD_API_v2.4.openapi.json","Render_Service_API_v2.4.openapi.json","Workshop_Platform_API_v2.4.openapi.json","Surface_Cut_API.openapi.json"];
const a=new Set(),c=new Set();
for(const file of files){
  const doc=JSON.parse(readFileSync(path.join(directory,file),"utf8"));
  for(const [route,operation] of Object.entries(doc.paths)){
    if (["/health","/health/live","/health/ready"].includes(route)) {
      assert(operation.get && !["post","put","patch","delete","head","options","trace"].some(method=>operation[method]), "Infrastructure probe must be private GET-only: "+route);
      continue;
    }
    assert(operation.post,"Unexpected non-POST business route: "+route);
    if(route.startsWith(platformBase)){
      const suffix=route.slice(platformBase.length);
      if(!["internal/job-callback","system/ready"].includes(suffix))c.add(suffix);
    }else if(route.startsWith(imageBase)){
      const suffix=route.slice(imageBase.length);
      if(!suffix.startsWith("reconstruction/"))a.add(suffix);
    }else assert(route.startsWith("/api/text2cad/v1/generation/")||route.startsWith("/api/render/v1/"),"Unexpected namespace: "+route);
  }
}
assert.deepEqual([...imageRoutes].sort(),[...a].sort(),"A route mismatch");
assert.deepEqual([...platformRoutes].sort(),[...c].sort(),"C route mismatch");
console.log("PASS cross-repo V2.4 public union: "+a.size+" A + "+c.size+" C");
