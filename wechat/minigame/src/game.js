import { createWxPlatform } from './platform.js';
import { createApp } from './app.js';
import { version } from '../package.json';

createApp(createWxPlatform(wx), { ...__APP_CONFIG__, buildVersion: version });
