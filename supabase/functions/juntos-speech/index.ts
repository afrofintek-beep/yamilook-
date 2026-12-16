import { speechHandler } from './handler.ts';
Deno.serve(speechHandler({ env: key => Deno.env.get(key), fetch }));
