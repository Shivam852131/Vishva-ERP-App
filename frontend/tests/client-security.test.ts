/**
 * Phase 10.6 — the mobile/client security gate.
 *
 * The Phase 10.4 hardening changed client behaviour that no existing test
 * covered, so nothing would have caught a regression (e.g. someone
 * re-adding the plaintext token fallback or the wildcard WebView origin).
 * This gate pins the invariants statically, in the same spirit as the
 * backend's security-hardening suites and the repo's other static gates
 * (page-header, accessibility, theme-tokens).
 *
 * These are ASSERTIONS ABOUT THE SOURCE, not runtime behaviour: the
 * platform rules (Keychain, WebView navigation, ATS) cannot be exercised
 * in the jest environment, but their configuration can be pinned.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, 'app');
const SRC = path.join(ROOT, 'src');
const ANDROID = path.join(ROOT, 'android');
const IOS = path.join(ROOT, 'ios');

function read(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

describe('Phase 10.6: session storage keeps no plaintext token and no plaintext PII', () => {
  const api = read(path.join(SRC, 'api.ts'));

  it('never writes the session token to AsyncStorage', () => {
    // The Phase 10.4 fix replaced the plaintext fallback with an
    // in-memory one; this pins it.
    expect(api).not.toMatch(/AsyncStorage\.setItem\(\s*TOKEN_KEY\s*,/);
    expect(api).not.toMatch(/AsyncStorage\.setItem\(\s*'campus_erp_token'\s*,/);
  });

  it('keeps a memory-only fallback and re-secures it when the store recovers', () => {
    expect(api).toMatch(/memoryToken/);
    expect(api).toMatch(/storage\.secureSet\(\s*SECURE_TOKEN_KEY\s*,\s*token/);
    expect(api).toMatch(/if \(resecured\) memoryToken = null/);
  });

  it('stores the user profile (PII) in the secure store, not only in AsyncStorage', () => {
    expect(api).toMatch(/SECURE_USER_KEY/);
    expect(api).toMatch(/storage\.secureSet\(\s*SECURE_USER_KEY/);
  });

  it('clears the secure token and the profile on sign-out', () => {
    expect(api).toMatch(/storage\.secureRemove\(\s*SECURE_TOKEN_KEY\s*\)/);
    expect(api).toMatch(/storage\.secureRemove\(\s*SECURE_USER_KEY\s*\)/);
  });
});

describe('Phase 10.6: the read cache cannot leak across accounts', () => {
  const auth = read(path.join(SRC, 'providers', 'AuthContext.tsx'));

  it('clears the fetch cache on every session change', () => {
    const clearCalls = auth.match(/clearFetchCache\(\)/g) || [];
    // login + register + loginWithToken + logout
    expect(clearCalls.length).toBeGreaterThanOrEqual(4);
  });

  it('imports the cache clear helper', () => {
    expect(auth).toMatch(/import \{[^}]*clearFetchCache[^}]*\} from '\.\.\/hooks\/useFetch'/);
  });
});

describe('Phase 10.6: no WebView may load an arbitrary origin', () => {
  const webviews = [
    path.join(SRC, 'jitsi', 'JitsiMeetingModal.tsx'),
    path.join(SRC, 'auth', 'GoogleSignInWebView.tsx'),
    path.join(SRC, 'localshare', 'hooks', 'useWebRTC.js'),
    path.join(SRC, 'components', 'RazorpayCheckoutModal.tsx'),
  ];

  it.each(webviews.map(f => [path.relative(ROOT, f), f]))('%s has no wildcard origin', (_label, file) => {
    expect(read(file)).not.toMatch(/originWhitelist=\{\s*\[\s*'\*'\s*\]\}/);
  });

  it('the meeting WebView pins the navigation to the meeting host', () => {
    const src = read(path.join(SRC, 'jitsi', 'JitsiMeetingModal.tsx'));
    expect(src).toMatch(/onShouldStartLoadWithRequest/);
    expect(src).toMatch(/new URL\(request\.url\)\.host === allowedHost/);
  });

  it('the LocalShare bridge WebView does not get file access', () => {
    const src = read(path.join(SRC, 'localshare', 'hooks', 'useWebRTC.js'));
    expect(src).toMatch(/allowFileAccess=\{false\}/);
    expect(src).not.toMatch(/allowFileAccess\s*(\/?>|\n)/);
  });

  it('the Google sign-in callback matches the scheme AND the host (not a prefix)', () => {
    const src = read(path.join(SRC, 'auth', 'GoogleSignInWebView.tsx'));
    expect(src).toMatch(/parsed\.protocol !== APP_REDIRECT_URL\.protocol/);
    expect(src).toMatch(/parsed\.host !== APP_REDIRECT_URL\.host/);
    // the old prefix match on the token-bearing URL must be gone
    expect(src).not.toMatch(/url\.startsWith\(`\$\{APP_REDIRECT\}`\)\s*\)\s*\{/);
  });

  it('the Google sign-in flow is restricted to the backend and Google hosts', () => {
    const src = read(path.join(SRC, 'auth', 'GoogleSignInWebView.tsx'));
    expect(src).toMatch(/accounts\.google\.com/);
    expect(src).toMatch(/new URL\(BASE_URL\)\.host/);
  });
});

describe('Phase 10.6: payment client behaviour', () => {
  const razorpay = read(path.join(SRC, 'razorpay.ts'));

  it('the demo payment short-circuit cannot run in a release build', () => {
    expect(razorpay).toMatch(/__DEV__ && order\.demo/);
  });

  it('server-supplied URLs are scheme-checked before they are opened', () => {
    expect(razorpay).toMatch(/export async function openExternalUrl/);
    expect(razorpay).toMatch(/allowed\.includes\(parsed\.protocol\)/);
    // no bare Linking.openURL of a server-supplied value
    expect(razorpay).not.toMatch(/await Linking\.openURL\(paymentUrl\)/);
  });
});

describe('Phase 10.6: Android backup and signing configuration', () => {
  const manifest = read(path.join(ANDROID, 'app', 'src', 'main', 'AndroidManifest.xml'));

  it('points dataExtractionRules at a data-extraction-rules document', () => {
    expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    expect(manifest).not.toContain('android:dataExtractionRules="@xml/backup_rules"');
  });

  it('keeps app backups disabled', () => {
    expect(manifest).toMatch(/android:allowBackup="false"/);
  });

  it('excludes the databases, preferences and files from any backup', () => {
    const rules = read(path.join(ANDROID, 'app', 'src', 'main', 'res', 'xml', 'data_extraction_rules.xml'));
    expect(rules).toContain('<data-extraction-rules>');
    for (const domain of ['database', 'sharedpref', 'file']) {
      expect(rules).toContain(`<exclude domain="${domain}"`);
    }
  });

  it('does not allow cleartext traffic', () => {
    expect(manifest).toMatch(/android:usesCleartextTraffic="false"/);
  });

  it('is not debuggable in the release build', () => {
    const gradle = read(path.join(ANDROID, 'app', 'build.gradle'));
    expect(gradle).toMatch(/debuggable false/);
  });

  it('refuses to sign a CI release build with the public debug keystore', () => {
    // The debug key's password is the literal 'android' in this public
    // repository, so a debug-key-signed "release" could be forged by anyone.
    // In CI the build must FAIL instead of falling back (a LOCAL build may
    // still fall back — that is the sideload convenience path).
    const gradle = read(path.join(ANDROID, 'app', 'build.gradle'));
    const start = gradle.indexOf('} else if (System.getenv("CI")');
    const ciBranch = gradle.slice(start, gradle.indexOf('} else {', start));
    expect(ciBranch).toMatch(/throw new GradleException/);
    expect(ciBranch).not.toMatch(/androiddebugkey/);
  });
});

describe('Phase 10.6: iOS configuration', () => {
  const plist = read(path.join(IOS, 'VishvaERP', 'Info.plist'));

  it('does not allow arbitrary loads or local networking', () => {
    expect(plist).toMatch(/<key>NSAllowsArbitraryLoads<\/key>\s*<false\/>/);
    expect(plist).toMatch(/<key>NSAllowsLocalNetworking<\/key>\s*<false\/>/);
  });

  it('has a real location usage description', () => {
    const match = plist.match(/<key>NSLocationWhenInUseUsageDescription<\/key>[\s\S]{0,200}?<string>([^<]*)<\/string>/);
    expect(match).not.toBeNull();
    expect((match as RegExpMatchArray)[1].trim().length).toBeGreaterThan(20);
  });

  it('does not declare the deprecated voip background mode', () => {
    expect(plist).not.toMatch(/<string>voip<\/string>/);
  });

  it('declares the collected data types in the privacy manifest', () => {
    const privacy = read(path.join(IOS, 'VishvaERP', 'PrivacyInfo.xcprivacy'));
    expect(privacy).toMatch(/NSPrivacyCollectedDataTypeEmailAddress/);
    expect(privacy).toMatch(/NSPrivacyCollectedDataTypePhoneNumber/);
    expect(privacy).toMatch(/NSPrivacyCollectedDataTypePreciseLocation/);
  });
});

describe('Phase 10.6: no credential material in the client sources', () => {
  function collect(dir: string, out: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', 'build', 'Pods', '.git'].includes(entry.name)) continue;
        collect(p, out);
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        out.push(p);
      }
    }
    return out;
  }

  it('finds no live key, private key or service-account material', () => {
    const files = [...collect(APP), ...collect(SRC)];
    const patterns = [
      /rzp_live_[A-Za-z0-9]{8,}/,
      /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
      /AIza[0-9A-Za-z_-]{30,}/,
      /AKIA[0-9A-Z]{16}/,
      /ghp_[0-9A-Za-z]{30,}/,
      /"type"\s*:\s*"service_account"/,
    ];
    for (const file of files) {
      const src = read(file);
      for (const pattern of patterns) {
        expect({ file: path.relative(ROOT, file), match: pattern.source, hit: pattern.test(src) })
          .toEqual({ file: path.relative(ROOT, file), match: pattern.source, hit: false });
      }
    }
  });

  it('keeps the bundle fallback key id a placeholder', () => {
    const env = read(path.join(SRC, 'config', 'env.ts'));
    expect(env).toMatch(/rzp_test_placeholder|APP_RAZORPAY_KEY_ID/);
    expect(env).not.toMatch(/rzp_live_/);
  });
});
