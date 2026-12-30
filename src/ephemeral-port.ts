import type http from "node:http";
import type { AddressInfo } from "node:net";

// Node's Fetch implementation rejects the Fetch standard's "bad ports". Some
// Windows and Linux ephemeral ranges overlap that list (for example 6000,
// 6665-6669, 6679, 6697, and 10080), so loopback tests retry if the OS assigns
// one after port 0 was requested.
const FETCH_UNSAFE_PORTS = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000,
  6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080
]);

function listenOnce(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

export async function listenOnAllowedPort(
  server: http.Server,
  port: number,
  host: string
): Promise<AddressInfo> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await listenOnce(server, port, host);
    const address = server.address() as AddressInfo;
    if (port !== 0 || !FETCH_UNSAFE_PORTS.has(address.port)) {
      return address;
    }
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
  throw new Error("unable to obtain a loopback port allowed by Fetch");
}
