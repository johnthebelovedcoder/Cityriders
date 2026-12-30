// PM2 process file for a small single-server install (e.g. Hostinger KVM 1).
// App lives in /srv/cityrider; secrets live in /etc/cityrider/*.env (never in git).
const ROOT = '/srv/cityrider';

// Wrap in bash so the env file is loaded without extra dependencies.
const withEnv = (envFile, cmd) => ({
  script: 'bash',
  args: ['-c', `set -a; . ${envFile}; set +a; exec ${cmd}`],
});

module.exports = {
  apps: [
    {
      name: 'cityrider-api',
      cwd: `${ROOT}/apps/api`,
      ...withEnv('/etc/cityrider/api.env', 'node --max-old-space-size=512 dist/apps/api/src/main.js'),
      max_memory_restart: '600M',
      autorestart: true,
    },
    {
      name: 'cityrider-web',
      cwd: `${ROOT}/apps/web`,
      ...withEnv('/etc/cityrider/web.env', 'node --max-old-space-size=384 node_modules/next/dist/bin/next start --port 3000'),
      max_memory_restart: '500M',
      autorestart: true,
    },
  ],
};
