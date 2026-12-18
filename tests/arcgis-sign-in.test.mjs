import test from "node:test";
import assert from "node:assert/strict";
import { pendingOAuthPortal } from "../js/engines/arcgis/arcgis-auth.js";
import { describeArcGIS, setArcGISAuth, withHeldToken } from "../js/engines/maplibre/arcgis-service.js";

const reply = (json, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => json });
const layerJson = { type: "Feature Layer", name: "Parcels", geometryType: "esriGeometryPolygon", fields: [{ name: "OBJECTID", type: "esriFieldTypeOID" }] };

test("a full-page OAuth return is recognised by its state's portal URL", () => {
  const state = encodeURIComponent(JSON.stringify({ portalUrl: "https://gis.acme.example/portal/", uid: "abc" }));
  assert.equal(pendingOAuthPortal({ search: `?code=xyz&state=${state}`, hash: "" }), "https://gis.acme.example/portal");
  assert.equal(pendingOAuthPortal({ search: "", hash: `#access_token=t&expires_in=60&state=${state}` }), "https://gis.acme.example/portal");
  assert.equal(pendingOAuthPortal({ search: "?code=xyz", hash: "" }), null, "a code without the SDK's state is someone else's");
  assert.equal(pendingOAuthPortal({ search: "?engine=arcgis", hash: "" }), null);
  assert.equal(pendingOAuthPortal({ search: "?code=1&state=not-json", hash: "" }), null);
});

test("a secured service signs in once, retries with the token, and keeps it out of the address", async (t) => {
  t.after(() => setArcGISAuth(null));
  const calls = [];
  let challenges = 0;
  setArcGISAuth({
    tokenFor: async () => null,
    challenge: async (url) => {
      challenges += 1;
      assert.match(url, /FeatureServer\/0$/);
      return "secret-token";
    },
  });
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, body: init.body || "" });
    return String(init.body || "").includes("token=secret-token")
      ? reply(layerJson)
      : reply({ error: { code: 499, message: "Token Required" } });
  };
  const layer = await describeArcGIS("https://gis.acme.example/server/rest/services/Parcels/FeatureServer/0", { fetchImpl });
  assert.equal(layer.kind, "feature");
  assert.equal(challenges, 1);
  assert.equal(calls.length, 2);
  assert.ok(!calls[1].url.includes("token="), "the token travels in the POST body");
});

test("a held token goes on the first request, and on tiles only as they are requested", async (t) => {
  t.after(() => setArcGISAuth(null));
  setArcGISAuth({
    tokenFor: async () => "held token",
    heldToken: (url) => (url.includes("gis.acme.example") ? "held token" : null),
    challenge: async () => assert.fail("no prompt when a token is held"),
  });
  const fetchImpl = async (url, init) => {
    assert.match(String(init?.body), /token=held\+token/);
    return reply({ currentVersion: 11.3, layers: [] });
  };
  const service = await describeArcGIS("https://gis.acme.example/server/rest/services/Base/MapServer", { fetchImpl });
  assert.equal(service.kind, "map-image");
  assert.ok(!service.tiles.urls[0].includes("token="), "the layer's tile template never holds the token");
  assert.match(withHeldToken(service.tiles.urls[0]), /&token=held%20token$/);
  assert.equal(withHeldToken("https://tiles.example.org/1/2/3.png"), "https://tiles.example.org/1/2/3.png");
});

test("a rejected token is handed back so the sign-in starts afresh", async (t) => {
  t.after(() => setArcGISAuth(null));
  let rejected;
  setArcGISAuth({ tokenFor: async () => "expired", challenge: async (_url, token) => { rejected = token; return "fresh"; } });
  const fetchImpl = async (_url, init) => (String(init.body).includes("token=fresh") ? reply(layerJson) : reply({ error: { code: 498, message: "Invalid token." } }));
  await describeArcGIS("https://gis.acme.example/server/rest/services/P/FeatureServer/0", { fetchImpl });
  assert.equal(rejected, "expired");
});

test("without a sign-in provider a secured service points to Add a Server", async () => {
  const fetchImpl = async () => reply({ error: { code: 499, message: "Token Required" } });
  await assert.rejects(describeArcGIS("https://gis.acme.example/server/rest/services/P/FeatureServer/0", { fetchImpl }), /Add a Server/);
});

test("a 403 to a signed-in request is a permission, not another prompt", async (t) => {
  t.after(() => setArcGISAuth(null));
  let challenges = 0;
  setArcGISAuth({ tokenFor: async () => "t", challenge: async () => { challenges += 1; return "t"; } });
  const fetchImpl = async () => reply({ error: { code: 403, message: "You do not have permissions to access this resource or perform this operation." } });
  await assert.rejects(describeArcGIS("https://gis.acme.example/server/rest/services/P/FeatureServer/0", { fetchImpl }), /permissions/);
  assert.equal(challenges, 0);
});
