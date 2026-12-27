import { appendFile, writeFile } from 'node:fs/promises';
import { sign } from 'node:crypto';

const apiOrigin = 'https://api.appstoreconnect.apple.com';
const bundleId = 'com.yamilook.app';
const {
  ASC_KEY_ID: keyId,
  ASC_ISSUER_ID: issuerId,
  ASC_PRIVATE_KEY: privateKey,
  REVIEW_OPERATION: operation,
  RELEASE_VERSION: version,
  BUILD_NUMBER: buildNumber,
  GITHUB_STEP_SUMMARY: summary,
} = process.env;

function token() {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'ES256', kid: keyId, typ: 'JWT' });
  const payload = encode({ iss: issuerId, iat: now, exp: now + 300, aud: 'appstoreconnect-v1' });
  const unsigned = `${header}.${payload}`;
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${unsigned}.${signature.toString('base64url')}`;
}

async function apple(path, { method = 'GET', query, data } = {}) {
  const url = new URL(path, apiOrigin);
  if (url.origin !== apiOrigin) throw new Error('Unexpected App Store Connect URL.');
  for (const [name, value] of Object.entries(query ?? {})) url.searchParams.set(name, value);

  const response = await fetch(url, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify({ data }),
  });
  if (response.status === 204) return null;
  const result = await response.json();
  if (!response.ok) {
    const codes = result.errors?.map(({ code }) => code).filter(Boolean).join(', ');
    throw new Error(`App Store Connect rejected ${method} ${url.pathname} (HTTP ${response.status}${codes ? `: ${codes}` : ''}). Check the version and its requirements in App Store Connect.`);
  }
  return result;
}

async function list(path, query) {
  const results = [];
  for (let next = path; next;) {
    const page = await apple(next, { query: next === path ? query : undefined });
    results.push(...page.data);
    next = page.links?.next;
  }
  return results;
}

function one(resources, description) {
  if (resources.length !== 1) {
    throw new Error(`Expected one ${description}. App Store Connect returned ${resources.length}.`);
  }
  return resources[0];
}

function relationship(type, id) {
  return { data: { type, id } };
}

async function report(message) {
  console.log(message);
  if (summary) await appendFile(summary, `${message}\n`);
}

async function run() {
  if (!keyId || !issuerId || !privateKey) {
    throw new Error('Configure ASC_KEY_ID, ASC_ISSUER_ID and ASC_PRIVATE_KEY in ios-app-review.');
  }
  if (operation !== 'check-review' && operation !== 'submit-review') {
    throw new Error('Select check-review or submit-review.');
  }
  if (!/^\d+(\.\d+){1,2}$/.test(version ?? '') || !/^[1-9]\d{0,3}(\.\d{1,2}){0,2}$/.test(buildNumber ?? '')) {
    throw new Error('Enter an exact App Store version and build number.');
  }

  const app = one(await list('/v1/apps', { 'filter[bundleId]': bundleId }), `app with bundle ID ${bundleId}`);
  const release = one(await list(`/v1/apps/${app.id}/appStoreVersions`, {
    'filter[platform]': 'IOS',
    'filter[versionString]': version,
    include: 'build',
  }), `existing iOS App Store version ${version}`);
  const build = one(await list('/v1/builds', {
    'filter[app]': app.id,
    'filter[preReleaseVersion.platform]': 'IOS',
    'filter[preReleaseVersion.version]': version,
    'filter[version]': buildNumber,
  }), `iOS build ${version} (${buildNumber})`);

  const description = `Yamilook ${version} (${buildNumber})`;
  const state = release.attributes.appVersionState ?? release.attributes.appStoreState;
  const attachedBuild = release.relationships?.build?.data?.id;
  if (['WAITING_FOR_REVIEW', 'IN_REVIEW', 'ACCEPTED', 'PENDING_DEVELOPER_RELEASE',
    'PENDING_APPLE_RELEASE', 'PROCESSING_FOR_DISTRIBUTION', 'READY_FOR_DISTRIBUTION',
    'PROCESSING_FOR_APP_STORE', 'READY_FOR_SALE'].includes(state)) {
    if (attachedBuild !== build.id) throw new Error(`Version ${version} is already in state ${state} with a different build.`);
    await report(`${description} is already in state ${state}.`);
    return;
  }
  if (build.attributes.processingState !== 'VALID' || build.attributes.expired !== false) {
    throw new Error(`${description} must finish processing and have a valid, unexpired build.`);
  }
  if (build.attributes.buildAudienceType === 'INTERNAL_ONLY') {
    throw new Error(`${description} was uploaded for internal testing only. Upload a regular App Store Connect build.`);
  }
  if (release.attributes.releaseType !== 'MANUAL' ||
      (release.attributes.reviewType && release.attributes.reviewType !== 'APP_STORE')) {
    throw new Error(`Set version ${version} to App Store review and manual release in App Store Connect.`);
  }
  if (!['PREPARE_FOR_SUBMISSION', 'READY_FOR_REVIEW', 'DEVELOPER_REJECTED', 'REJECTED'].includes(state)) {
    throw new Error(`Version ${version} cannot be submitted from state ${state}. Resolve the existing submission in App Store Connect.`);
  }

  const drafts = await list(`/v1/apps/${app.id}/reviewSubmissions`, {
    'filter[platform]': 'IOS',
    'filter[state]': 'READY_FOR_REVIEW',
  });
  const draft = drafts.length ? one(drafts, 'unambiguous iOS review draft') : null;
  const items = draft ? await list(`/v1/reviewSubmissions/${draft.id}/items`) : [];
  if (items.length && (items.length !== 1 || items[0].relationships?.appStoreVersion?.data?.id !== release.id)) {
    throw new Error('The iOS review draft contains other items. Review the draft in App Store Connect.');
  }
  if (attachedBuild && attachedBuild !== build.id) {
    throw new Error(`Version ${version} already has a different build. Remove it or select the intended build in App Store Connect.`);
  }

  if (operation === 'check-review') {
    await report(`${description} is valid and matches the manually released App Store version. Apple checks metadata and compliance when it receives the submission.`);
    return;
  }

  if (!attachedBuild) {
    await apple(`/v1/appStoreVersions/${release.id}/relationships/build`, {
      method: 'PATCH',
      ...relationship('builds', build.id),
    });
  }
  const submission = draft ?? (await apple('/v1/reviewSubmissions', {
    method: 'POST',
    data: {
      type: 'reviewSubmissions',
      attributes: { platform: 'IOS' },
      relationships: { app: relationship('apps', app.id) },
    },
  })).data;
  if (!items.length) {
    await apple('/v1/reviewSubmissionItems', {
      method: 'POST',
      data: {
        type: 'reviewSubmissionItems',
        relationships: {
          reviewSubmission: relationship('reviewSubmissions', submission.id),
          appStoreVersion: relationship('appStoreVersions', release.id),
        },
      },
    });
  }
  const result = await apple(`/v1/reviewSubmissions/${submission.id}`, {
    method: 'PATCH',
    data: {
      type: 'reviewSubmissions',
      id: submission.id,
      attributes: { submitted: true },
    },
  });
  await report(`${description} submitted to App Review (${result.data.attributes.state}). Release is manual after approval.`);
}

try {
  if (operation === 'download-profile') {
    const name = process.env.MASSA_TAP_PILOT === '1' ? 'MASSA TAP Piloto App Store' :
      process.env.KOSOLOLA_PROFILE === '1' ? 'KOSOLOLA iOS App Store CI' : 'YAMILOOK iOS App Store CI';
    const { data } = await apple('/v1/profiles', { query: {
      'filter[name]': name, 'filter[profileType]': 'IOS_APP_STORE',
      limit: '100',
    } });
    const matches = data.filter(p => p.attributes.name === name &&
      p.attributes.profileType === 'IOS_APP_STORE' && p.attributes.profileState === 'ACTIVE');
    if (matches.length !== 1) throw new Error('Expected one active '+name+' profile.');
    const profile = await apple('/v1/profiles/' + encodeURIComponent(matches[0].id));
    const content = profile.data.attributes.profileContent;
    if (!content) throw new Error('Missing signed Apple provisioning profile.');
    await writeFile(process.env.PROFILE_PATH, Buffer.from(content, 'base64'), { flag: 'wx', mode: 0o600 });
  } else {
    await run();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
