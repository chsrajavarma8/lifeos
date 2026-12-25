// Vercel entry for the "api" service. Vercel checks that this file exists before building, so it is
// committed; it loads dist/vercel.js, which the service's buildCommand creates with tsup (that bundle
// includes @lifeos/shared, whose package ships TypeScript source that plain Node can't run).
// The express import is only here so Vercel recognises this as an Express app.
import 'express';
export { default } from './dist/vercel.js';
