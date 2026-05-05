import { createApp } from "./wasp-config/index.js";

const app = createApp();

// All four accepted import shapes:
import MainPage from "./src/MainPage";
import { getTasks } from "./src/operations";
import { archive as archiveTask } from "./src/operations";
import * as ops from "./src/operations";

app.page("MainPage", { component: MainPage });
app.query("getTasks", { fn: getTasks });
app.action("archiveTask", { fn: archiveTask });
app.action("logout", { fn: ops.logout });

export const decls = app.decls;
