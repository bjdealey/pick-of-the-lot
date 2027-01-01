import { setUp as setUpModels } from './models-form.ts';
import { setUp as setUpMustHaves } from './must-haves-form.ts';
import { setUp as setUpMileage } from './settings-form.ts';

await Promise.all([setUpMileage(document), setUpModels(document), setUpMustHaves(document)]);
