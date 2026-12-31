import test from 'node:test';
import assert from 'node:assert/strict';

import {
  extractGraphIdFromHost,
  generateGraphId,
  isValidGraphId,
  presignR2PutUrl,
  validateEmbedOrigins,
  validateInitReleaseRequest,
  type CommitReleaseResponse,
  type CreateGraphResponse,
  type InitReleaseResponse,
  type ListGraphsResponse
} from '../shared/src/index.ts';
import { handleEdgeRequest, type EdgeRouterEnv } from '../edge-router/src/index.ts';
import {
  handlePublishRequest,
  runGarbageCollection,
  type PublishApiEnv
} from '../publish-api/src/index.ts';
import { MemoryCache, MemoryKV, MemoryR2 } from './mocks.ts';

const BASE_DOMAIN = 'graphs.example.com';
const PUBLISHER_KEY = 'pub_secret_test_key_12345';

function makeTestEnvs(): {
  kv: MemoryKV;
  r2: MemoryR2;
  cache: MemoryCache;
  publishEnv: PublishApiEnv;
  edgeEnv: EdgeRouterEnv;
} {
  const kv = new MemoryKV();
  const r2 = new MemoryR2();
  const cache = new MemoryCache();

  const publishEnv: PublishApiEnv = {
    GRAPHS_KV: kv,
    GRAPHS_BUCKET: r2,
    BASE_DOMAIN,
    PUBLISHER_API_KEY: PUBLISHER_KEY,
    R2_ACCOUNT_ID: 'acct123456',
    R2_BUCKET_NAME: 'qst-web-graphs',
    R2_ACCESS_KEY_ID: 'AKIA_TEST_KEY',
    R2_SECRET_ACCESS_KEY: 'SECRET_TEST_KEY_VALUE',
    GC_RETENTION_DAYS: '14'
  };

  const edgeEnv: EdgeRouterEnv = {
    GRAPHS_KV: kv,
    GRAPHS_BUCKET: r2,
    BASE_DOMAIN,
    DEFAULT_VIEWER_VERSION: 'v0.1.0'
  };

  return { kv, r2, cache, publishEnv, edgeEnv };
}

test('shared validation & crypto helpers', async () => {
  const id1 = generateGraphId();
  const id2 = generateGraphId();
  assert.equal(id1.length, 26);
  assert.equal(isValidGraphId(id1), true);
  assert.notEqual(id1, id2);

  // Host parsing
  assert.equal(extractGraphIdFromHost(`${id1}.${BASE_DOMAIN}`, BASE_DOMAIN), id1);
  assert.equal(extractGraphIdFromHost(`${id1}.${BASE_DOMAIN}:443`, BASE_DOMAIN), id1);
  assert.equal(extractGraphIdFromHost(BASE_DOMAIN, BASE_DOMAIN), null);
  assert.equal(extractGraphIdFromHost(`www.${BASE_DOMAIN}`, BASE_DOMAIN), null);
  assert.equal(extractGraphIdFromHost(`api.${BASE_DOMAIN}`, BASE_DOMAIN), null);
  assert.equal(extractGraphIdFromHost(`a.${id1}.${BASE_DOMAIN}`, BASE_DOMAIN), null);
  assert.equal(extractGraphIdFromHost(`invalid-id.${BASE_DOMAIN}`, BASE_DOMAIN), null);

  // Embed origins
  const okOrigins = validateEmbedOrigins([
    'https://canvas.example.edu',
    'https://canvas.example.edu/',
    'https://lms.school.org:8443'
  ]);
  assert.equal(okOrigins.ok, true);
  if (okOrigins.ok) {
    assert.deepEqual(okOrigins.origins, [
      'https://canvas.example.edu',
      'https://lms.school.org:8443'
    ]);
  }
  assert.equal(validateEmbedOrigins(['http://insecure.example.edu']).ok, false);
  assert.equal(validateEmbedOrigins(['https://canvas.example.edu/course/1']).ok, false);

  // Release manifest validation
  assert.equal(
    validateInitReleaseRequest({
      release_hash: '9f86d081884c7d65',
      files: [{ path: 'manifest.json', size: 120, content_type: 'application/json' }]
    }).ok,
    true
  );
  assert.equal(
    validateInitReleaseRequest({
      release_hash: '9f86d081884c7d65',
      files: [{ path: 'guides/intro.json', size: 100, content_type: 'application/json' }]
    }).ok,
    false,
    'must require manifest.json'
  );
  assert.equal(
    validateInitReleaseRequest({
      release_hash: '9f86d081884c7d65',
      files: [
        { path: 'manifest.json', size: 100, content_type: 'application/json' },
        { path: 'evil.html', size: 100, content_type: 'text/html' }
      ]
    }).ok,
    false,
    'must reject .html in data release'
  );
  assert.equal(
    validateInitReleaseRequest({
      release_hash: '9f86d081884c7d65',
      files: [
        { path: 'manifest.json', size: 100, content_type: 'application/json' },
        { path: '../escape.json', size: 100, content_type: 'application/json' }
      ]
    }).ok,
    false,
    'must reject traversal paths'
  );

  // SigV4 presigned PUT URL structure
  const signed = await presignR2PutUrl(
    {
      accountId: 'acct123456',
      bucketName: 'qst-web-graphs',
      accessKeyId: 'AKIA_TEST_KEY',
      secretAccessKey: 'SECRET_TEST_KEY_VALUE',
      expiresInSeconds: 600
    },
    `graphs/${id1}/releases/9f86d081884c7d65/manifest.json`,
    'application/json; charset=utf-8',
    new Date('2026-12-06T05:00:00Z')
  );
  const parsed = new URL(signed.uploadUrl);
  assert.equal(parsed.host, 'acct123456.r2.cloudflarestorage.com');
  assert.equal(parsed.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.equal(parsed.searchParams.get('X-Amz-Expires'), '600');
  assert.equal(parsed.searchParams.get('X-Amz-SignedHeaders'), 'content-type;host');
  assert.match(parsed.searchParams.get('X-Amz-Signature') || '', /^[a-f0-9]{64}$/);
});

test('end-to-end Publish API -> Edge Router serving, isolation, rollback, and delete', async () => {
  const { r2, cache, publishEnv, edgeEnv } = makeTestEnvs();

  // Seed shared viewer shell v0.1.0 on R2 and update viewer:latest
  await r2.put('viewer/v0.1.0/index.html', '<!doctype html><html><body>VIEWER_V010</body></html>', {
    httpMetadata: { contentType: 'text/html; charset=utf-8' }
  });
  await r2.put('viewer/v0.1.0/assets/index.abc.js', 'console.log("viewer");', {
    httpMetadata: { contentType: 'application/javascript; charset=utf-8' }
  });

  const viewerRes = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/viewer/latest', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${PUBLISHER_KEY}` },
      body: JSON.stringify({ version: 'v0.1.0' })
    }),
    publishEnv
  );
  assert.equal(viewerRes.status, 200);

  // 1. Unauthenticated POST /v1/graphs fails
  const unauthCreate = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs', { method: 'POST' }),
    publishEnv
  );
  assert.equal(unauthCreate.status, 401);

  // 2. Provision Graph A (default no embed) and Graph B (with Canvas embed origin)
  const createARes = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${PUBLISHER_KEY}` },
      body: JSON.stringify({})
    }),
    publishEnv
  );
  assert.equal(createARes.status, 201);
  const graphA = (await createARes.json()) as CreateGraphResponse;
  assert.ok(isValidGraphId(graphA.graph_id));
  assert.ok(graphA.manage_token.startsWith('qst_mt_'));

  const createBRes = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${PUBLISHER_KEY}` },
      body: JSON.stringify({ embed_origins: ['https://canvas.example.edu'] })
    }),
    publishEnv
  );
  assert.equal(createBRes.status, 201);
  const graphB = (await createBRes.json()) as CreateGraphResponse;

  // Before commit (status === 'pending'), Edge Router returns generic 404
  const pendingResp = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(pendingResp.status, 404);
  const pendingBody = await pendingResp.text();

  // 3. Init release v1 for Graph A using manage_token (verify Graph B token cannot touch Graph A!)
  const wrongTokenInit = await handlePublishRequest(
    new Request(`https://api.graphs.example.com/v1/graphs/${graphA.graph_id}/releases/init`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${graphB.manage_token}` },
      body: JSON.stringify({
        release_hash: '1111111111111111',
        files: [{ path: 'manifest.json', size: 50, content_type: 'application/json' }]
      })
    }),
    publishEnv
  );
  assert.equal(wrongTokenInit.status, 401);

  const relV1 = '1111111111111111';
  const initV1Res = await handlePublishRequest(
    new Request(`https://api.graphs.example.com/v1/graphs/${graphA.graph_id}/releases/init`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${graphA.manage_token}` },
      body: JSON.stringify({
        release_hash: relV1,
        files: [
          { path: 'manifest.json', size: 50, content_type: 'application/json; charset=utf-8' },
          { path: 'guides/intro.json', size: 40, content_type: 'application/json; charset=utf-8' }
        ]
      })
    }),
    publishEnv
  );
  assert.equal(initV1Res.status, 200);
  const initV1 = (await initV1Res.json()) as InitReleaseResponse;
  assert.equal(initV1.uploads.length, 2);

  // Commit before uploading to R2 must fail
  const prematureCommit = await handlePublishRequest(
    new Request(
      `https://api.graphs.example.com/v1/graphs/${graphA.graph_id}/releases/${relV1}/commit`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${graphA.manage_token}` },
        body: JSON.stringify({})
      }
    ),
    publishEnv
  );
  assert.equal(prematureCommit.status, 400);

  // Simulate direct-to-R2 PUT uploads for Graph A v1 and Graph B v1
  await r2.put(`graphs/${graphA.graph_id}/releases/${relV1}/manifest.json`, '{"version":"v1"}', {
    httpMetadata: { contentType: 'application/json; charset=utf-8' }
  });
  await r2.put(`graphs/${graphA.graph_id}/releases/${relV1}/guides/intro.json`, '{"id":"intro","v":1}', {
    httpMetadata: { contentType: 'application/json; charset=utf-8' }
  });
  await r2.put(`graphs/${graphB.graph_id}/releases/${relV1}/manifest.json`, '{"graph":"B"}', {
    httpMetadata: { contentType: 'application/json; charset=utf-8' }
  });

  const commitAV1 = await handlePublishRequest(
    new Request(
      `https://api.graphs.example.com/v1/graphs/${graphA.graph_id}/releases/${relV1}/commit`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${graphA.manage_token}` },
        body: JSON.stringify({ expected_files: ['manifest.json', 'guides/intro.json'] })
      }
    ),
    publishEnv
  );
  assert.equal(commitAV1.status, 200);
  const commitAData = (await commitAV1.json()) as CommitReleaseResponse;
  assert.equal(commitAData.active_release, relV1);
  assert.equal(commitAData.status, 'active');

  const commitBV1 = await handlePublishRequest(
    new Request(
      `https://api.graphs.example.com/v1/graphs/${graphB.graph_id}/releases/${relV1}/commit`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${graphB.manage_token}` },
        body: JSON.stringify({})
      }
    ),
    publishEnv
  );
  assert.equal(commitBV1.status, 200);

  // 4. Verify Edge Router serves Graph A with strict security headers & frame-ancestors 'none'
  const rootA = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/guide/intro?lines=1-3`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(rootA.status, 200);
  assert.equal(await rootA.text(), '<!doctype html><html><body>VIEWER_V010</body></html>');
  assert.equal(rootA.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(rootA.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
  assert.equal(rootA.headers.get('x-content-type-options'), 'nosniff');
  assert.match(rootA.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  assert.equal(rootA.headers.get('cache-control'), 'public, max-age=0, must-revalidate');

  // Verify Graph B hits the SAME cached viewer index.html yet receives ITS OWN frame-ancestors policy
  const rootB = await handleEdgeRequest(
    new Request(`https://${graphB.graph_id}.${BASE_DOMAIN}/`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(rootB.status, 200);
  assert.ok(cache.hits >= 1, 'viewer index.html should be served from edge cache');
  assert.match(
    rootB.headers.get('content-security-policy') || '',
    /frame-ancestors https:\/\/canvas\.example\.edu;/
  );

  // Verify /assets/* immutable caching and 404 on missing asset
  const assetResp = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/assets/index.abc.js`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(assetResp.status, 200);
  assert.equal(assetResp.headers.get('cache-control'), 'public, max-age=31536000, immutable');

  const missingAsset = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/assets/nope.js`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(missingAsset.status, 404);

  // Verify /data/* routes, ETag 304, and missing /data/* 404
  const dataResp = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/data/manifest.json`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(dataResp.status, 200);
  assert.equal(await dataResp.text(), '{"version":"v1"}');
  assert.equal(dataResp.headers.get('etag'), `"${relV1}"`);

  const notMod = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/data/manifest.json`, {
      headers: { 'If-None-Match': `"${relV1}"` }
    }),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(notMod.status, 304);

  const missingData = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/data/guides/missing.json`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(missingData.status, 404);

  // Verify /robots.txt lets Google and Bing in to read noindex, and blocks everyone else
  const robotsResp = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/robots.txt`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(robotsResp.status, 200);
  assert.equal(
    await robotsResp.text(),
    'User-agent: Googlebot\nUser-agent: bingbot\nAllow: /\n\nUser-agent: *\nDisallow: /\n'
  );
  const crawledData = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/data/manifest.json`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(crawledData.status, 200);
  assert.equal(crawledData.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');

  // 5. Publish v2 and verify atomic update + instant rollback to v1
  const relV2 = '2222222222222222';
  await r2.put(`graphs/${graphA.graph_id}/releases/${relV2}/manifest.json`, '{"version":"v2"}', {
    httpMetadata: { contentType: 'application/json; charset=utf-8' }
  });
  const commitV2 = await handlePublishRequest(
    new Request(
      `https://api.graphs.example.com/v1/graphs/${graphA.graph_id}/releases/${relV2}/commit`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${graphA.manage_token}` },
        body: JSON.stringify({})
      }
    ),
    publishEnv
  );
  assert.equal(commitV2.status, 200);
  const v2Data = (await commitV2.json()) as CommitReleaseResponse;
  assert.equal(v2Data.active_release, relV2);
  assert.equal(v2Data.previous_release, relV1);

  const servedV2 = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/data/manifest.json`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(await servedV2.text(), '{"version":"v2"}');

  // Rollback back to v1
  const rollbackRes = await handlePublishRequest(
    new Request(`https://api.graphs.example.com/v1/graphs/${graphA.graph_id}/rollback`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${graphA.manage_token}` },
      body: JSON.stringify({})
    }),
    publishEnv
  );
  assert.equal(rollbackRes.status, 200);

  const servedAfterRollback = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/data/manifest.json`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(await servedAfterRollback.text(), '{"version":"v1"}');

  // 6. Settings: manage_token cannot suspend (403), publisher key can suspend -> Edge returns identical 404
  const forbiddenSuspend = await handlePublishRequest(
    new Request(`https://api.graphs.example.com/v1/graphs/${graphA.graph_id}/settings`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${graphA.manage_token}` },
      body: JSON.stringify({ status: 'suspended' })
    }),
    publishEnv
  );
  assert.equal(forbiddenSuspend.status, 403);

  const pubSuspend = await handlePublishRequest(
    new Request(`https://api.graphs.example.com/v1/graphs/${graphA.graph_id}/settings`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${PUBLISHER_KEY}` },
      body: JSON.stringify({ status: 'suspended' })
    }),
    publishEnv
  );
  assert.equal(pubSuspend.status, 200);

  const suspendedResp = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(suspendedResp.status, 404);
  assert.equal(await suspendedResp.text(), pendingBody, 'suspended 404 must match generic 404');

  // 7. Delete Graph A -> wipes R2 prefix and returns identical generic 404
  const delRes = await handlePublishRequest(
    new Request(`https://api.graphs.example.com/v1/graphs/${graphA.graph_id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${graphA.manage_token}` }
    }),
    publishEnv
  );
  assert.equal(delRes.status, 200);

  const remainingA = await r2.list({ prefix: `graphs/${graphA.graph_id}/` });
  assert.equal(remainingA.objects.length, 0);

  const deletedResp = await handleEdgeRequest(
    new Request(`https://${graphA.graph_id}.${BASE_DOMAIN}/`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(deletedResp.status, 404);
  assert.equal(await deletedResp.text(), pendingBody, 'deleted 404 must match generic 404');

  const unknownResp = await handleEdgeRequest(
    new Request(`https://aaaaaaaaaaaaaaaaaaaaaaaaaa.${BASE_DOMAIN}/`),
    edgeEnv,
    undefined,
    cache
  );
  assert.equal(unknownResp.status, 404);
  assert.equal(await unknownResp.text(), pendingBody, 'unknown 404 must match generic 404');
});

test('scheduled garbage collection deletes old unreferenced releases while keeping active & previous', async () => {
  const { r2, publishEnv } = makeTestEnvs();

  const createRes = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${PUBLISHER_KEY}` }
    }),
    publishEnv
  );
  const created = (await createRes.json()) as CreateGraphResponse;
  const gid = created.graph_id;

  const oldDate = new Date('2026-10-01T00:00:00Z');
  const recentDate = new Date('2026-12-05T00:00:00Z');

  // Seed 3 releases: relOld (unreferenced + old), relPrev (previous), relActive (active)
  r2.putWithDate(`graphs/${gid}/releases/aaaaaaaaaaaaaaaa/manifest.json`, '{}', oldDate);
  r2.putWithDate(`graphs/${gid}/releases/bbbbbbbbbbbbbbbb/manifest.json`, '{}', oldDate);
  r2.putWithDate(`graphs/${gid}/releases/cccccccccccccccc/manifest.json`, '{}', recentDate);

  // Commit b then c -> active=c, previous=b, unreferenced=a
  for (const rel of ['bbbbbbbbbbbbbbbb', 'cccccccccccccccc']) {
    const res = await handlePublishRequest(
      new Request(`https://api.graphs.example.com/v1/graphs/${gid}/releases/${rel}/commit`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${created.manage_token}` }
      }),
      publishEnv
    );
    assert.equal(res.status, 200);
  }

  const gcResult = await runGarbageCollection(publishEnv, new Date('2026-12-06T00:00:00Z'));
  assert.equal(gcResult.graphsScanned, 1);
  assert.equal(gcResult.objectsDeleted, 1);

  assert.equal(await r2.head(`graphs/${gid}/releases/aaaaaaaaaaaaaaaa/manifest.json`), null);
  assert.notEqual(await r2.head(`graphs/${gid}/releases/bbbbbbbbbbbbbbbb/manifest.json`), null);
  assert.notEqual(await r2.head(`graphs/${gid}/releases/cccccccccccccccc/manifest.json`), null);
});

test('GET /v1/graphs requires publisher key, excludes deleted by default, and supports include_deleted=true', async () => {
  const { publishEnv } = makeTestEnvs();

  const unauthRes = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs', { method: 'GET' }),
    publishEnv
  );
  assert.equal(unauthRes.status, 401);

  const createA = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${PUBLISHER_KEY}` }
    }),
    publishEnv
  );
  const graphA = (await createA.json()) as CreateGraphResponse;

  const createB = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${PUBLISHER_KEY}` }
    }),
    publishEnv
  );
  const graphB = (await createB.json()) as CreateGraphResponse;

  // Manage token alone must not be allowed to list all graphs
  const manageListRes = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs', {
      method: 'GET',
      headers: { Authorization: `Bearer ${graphA.manage_token}` }
    }),
    publishEnv
  );
  assert.equal(manageListRes.status, 401);

  // Delete graphA
  const delRes = await handlePublishRequest(
    new Request(`https://api.graphs.example.com/v1/graphs/${graphA.graph_id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${graphA.manage_token}` }
    }),
    publishEnv
  );
  assert.equal(delRes.status, 200);

  // Default list excludes deleted graphA
  const listRes = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs', {
      method: 'GET',
      headers: { Authorization: `Bearer ${PUBLISHER_KEY}` }
    }),
    publishEnv
  );
  assert.equal(listRes.status, 200);
  const listBody = (await listRes.json()) as ListGraphsResponse;
  assert.equal(listBody.graphs.length, 1);
  assert.equal(listBody.graphs[0].graph_id, graphB.graph_id);
  assert.equal(listBody.graphs[0].url, `https://${graphB.graph_id}.${BASE_DOMAIN}`);

  // include_deleted=true returns both
  const listAllRes = await handlePublishRequest(
    new Request('https://api.graphs.example.com/v1/graphs?include_deleted=true', {
      method: 'GET',
      headers: { Authorization: `Bearer ${PUBLISHER_KEY}` }
    }),
    publishEnv
  );
  assert.equal(listAllRes.status, 200);
  const listAllBody = (await listAllRes.json()) as ListGraphsResponse;
  assert.equal(listAllBody.graphs.length, 2);
});
