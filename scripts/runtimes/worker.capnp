using Workerd = import "/workerd/workerd.capnp";

# `verify-runtimes.mjs` puts the bundle beside a copy of this file.
const config :Workerd.Config = (
  services = [
    (name = "main", worker = .main),
    # The company runs on this machine, which a Worker may not reach by default.
    (name = "network", network = (allow = ["private"])),
  ],
  sockets = [(name = "http", address = "127.0.0.1:0", http = (), service = "main")],
);

# The flag is for `node:assert` of the promises. Dial needs none.
const main :Workerd.Worker = (
  modules = [(name = "worker", esModule = embed "worker.mjs")],
  compatibilityDate = "2026-12-01",
  compatibilityFlags = ["nodejs_compat"],
  globalOutbound = "network",
);
