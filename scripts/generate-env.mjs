import { existsSync, writeFileSync, mkdirSync } from 'fs';

const target = 'src/environments/environment.ts';
const hasGoogleVars = Object.keys(process.env).some((name) => name.startsWith('GOOGLE_'));

// A hand-written environment.ts holds local credentials; without env vars there is nothing to replace it with.
if (!hasGoogleVars && existsSync(target)) {
  console.log('environment.ts kept: no GOOGLE_* variables set');
  process.exit(0);
}

const content = `export const environment = {
  production: ${process.env['NODE_ENV'] === 'production'},
  googleClientId: '${process.env['GOOGLE_CLIENT_ID'] ?? ''}',
  googleApiKey: '${process.env['GOOGLE_API_KEY'] ?? ''}',
  googleWebClientSecret: '${process.env['GOOGLE_WEB_CLIENT_SECRET'] ?? ''}',
  googleMobileClientId: '${process.env['GOOGLE_MOBILE_CLIENT_ID'] ?? ''}',
  googleMobileClientSecret: '${process.env['GOOGLE_MOBILE_CLIENT_SECRET'] ?? ''}',
};
`;

mkdirSync('src/environments', { recursive: true });
writeFileSync(target, content);
console.log('environment.ts generated');
