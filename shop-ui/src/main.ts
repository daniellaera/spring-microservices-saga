import 'zone.js';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { fixAutofocus } from './app/primeng-fixes';

fixAutofocus();
bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
