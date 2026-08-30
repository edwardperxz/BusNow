// Entry alternativo, solo para `npm run perf:proof`. La app real sigue arrancando por index.js.
import { registerRootComponent } from 'expo';

import PerfProofApp from './PerfProofApp';

registerRootComponent(PerfProofApp);
