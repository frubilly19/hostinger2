import {configurationError,createStorage} from '../server/hostinger-storage.mjs';
const problem=configurationError(process.env);
if(problem){console.error(problem);process.exit(1);}
try{await createStorage(process.env).check();console.log('Supabase database and private file bucket are ready.');}
catch(error){console.error(error.message);process.exitCode=1;}
