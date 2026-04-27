import * as fs from 'fs';
import * as path from 'path';

interface QAConfig {
  criticalRoutes: string[];
  forbiddenRoleRoutes: string[];
}

function loadConfig(): QAConfig {
  const customPath = path.resolve(__dirname, '../../qa-config.json');
  const examplePath = path.resolve(__dirname, '../../qa-config.example.json');
  const file = fs.existsSync(customPath) ? customPath : examplePath;
  return JSON.parse(fs.readFileSync(file, 'utf-8')) as QAConfig;
}

const config = loadConfig();

export const CRITICAL_ROUTES: string[] = config.criticalRoutes;
export const FORBIDDEN_ROLE_ROUTES: string[] = config.forbiddenRoleRoutes;
