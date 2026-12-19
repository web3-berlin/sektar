/**
 * An Etherscan API key, saved where the Distyra key lives: a connection in
 * the Workflows drive for the Etherscan piece, whose one secret field
 * (`apiKey`) refers to the value in the workflow runtime's secret store. The
 * key itself never enters a document; the connection holds its reference.
 * Saving it checks it at once, through the piece (the cheapest Etherscan
 * call that needs a working key).
 */
import { actions as connectionActions } from "@powerhousedao/workflow/document-models/connection";
import { generateId, type Action } from "document-model";

/** The Etherscan piece's connector, as Workflow Studio names it from the package */
export const ETHERSCAN_CONNECTOR =
  "@powerhousedao/etherscan-piece#etherscan-piece";
/** The piece's auth prop the key fills */
const SECRET_NAME = "apiKey";
const CONNECTION_NAME = "Etherscan";
/** As Workflow Studio labels a secret: the connection, then the field */
const SECRET_LABEL = "Etherscan · API Key";

/**
 * The switchboard checks its own copy of the connection, which the setup
 * reaches by sync a moment after it was written here: until then the check
 * finds no piece or no key. It is asked again for a while; any other answer
 * is the key's.
 */
const NOT_THERE_YET = [
  /^Connection is not configured$/,
  /^Could not resolve a version for piece ""/,
];
const CHECK_TRIES = 10;
const CHECK_EVERY_MS = 1000;

export type KeyDeps = {
  /** Makes a connection document in the Workflows drive; its id */
  addConnection(name: string): Promise<string>;
  dispatch(id: string, actions: Action[]): Promise<unknown>;
  createSecret(
    documentId: string,
    value: string,
    label: string,
  ): Promise<{ ref: string }>;
  checkConnection(id: string): Promise<{ ok: boolean; detail: string | null }>;
  /** Waits between checks; a timer by default */
  wait?: (ms: number) => Promise<void>;
};

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Saves a key as a new Etherscan connection and checks it. `reuse`: the
 * connection an earlier key that did not work was saved on, which takes
 * this one in its place rather than leaving another connection behind.
 */
export async function saveEtherscanKey(
  deps: KeyDeps,
  apiKey: string,
  reuse?: string,
): Promise<{ connectionId: string; ok: boolean; detail: string | null }> {
  const connectionId = reuse ?? (await deps.addConnection(CONNECTION_NAME));
  if (!reuse) {
    await deps.dispatch(connectionId, [
      connectionActions.setConnectionName({ name: CONNECTION_NAME }),
      connectionActions.setName(CONNECTION_NAME),
      connectionActions.setConnector({
        connectorId: ETHERSCAN_CONNECTOR,
        authType: "CUSTOM_AUTH",
      }),
    ]);
  }
  const { ref } = await deps.createSecret(
    connectionId,
    apiKey.trim(),
    SECRET_LABEL,
  );
  await deps.dispatch(connectionId, [
    connectionActions.setSecretRef({
      id: generateId(),
      name: SECRET_NAME,
      ref,
    }),
  ]);
  const wait = deps.wait ?? sleep;
  for (let tries = 1; ; tries += 1) {
    const check = await deps.checkConnection(connectionId);
    const early = NOT_THERE_YET.some((p) => p.test(check.detail ?? ""));
    if (check.ok || !early || tries >= CHECK_TRIES) {
      return { connectionId, ok: check.ok, detail: check.detail };
    }
    await wait(CHECK_EVERY_MS);
  }
}
