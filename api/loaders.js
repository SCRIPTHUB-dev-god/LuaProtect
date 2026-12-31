import {
  getLoader,
  getLoaderEditSource,
  getLoaderSource,
} from "./_store.js";
import { publicLoader, sendError, setNoStore } from "./_shared.js";

const ENABLE_PRINT_OFF_MARKER = "--[[luau-pro-enable-print:false]]";

export default async function handler(req, res) {
  setNoStore(res);

  try {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return sendError(res, 405, "Method not allowed.");
    }

    const url = new URL(req.url || "/", "https://luau-pro.vercel.app");
    const id = String(req.query?.id || url.searchParams.get("id") || "");
    if (!id) return sendError(res, 400, "Loader id is required.");

    const loader = await getLoader(id);
    if (!loader) return sendError(res, 404, "Loader not found.");

    const storedSource = await getLoaderSource(loader);
    if (typeof storedSource !== "string") {
      return sendError(res, 404, "main.lua not found.");
    }

    const enablePrint =
      loader.enablePrint !== false &&
      !storedSource.startsWith(ENABLE_PRINT_OFF_MARKER);
    const runtimeSource = storedSource.startsWith(ENABLE_PRINT_OFF_MARKER)
      ? storedSource.slice(ENABLE_PRINT_OFF_MARKER.length).replace(/^\r?\n/, "")
      : storedSource;
    const editSource = await getLoaderEditSource(loader);
    const source = editSource || runtimeSource;

    return res.status(200).json({
      loader: { ...publicLoader(loader), enablePrint },
      source,
      editSource,
      isLoadstring: Boolean(editSource),
      enablePrint,
      sourceVersion: loader.sourceVersion || null,
      sourceHash: loader.sourceHash || null,
      updatedAt: loader.updatedAt || null,
    });
  } catch (error) {
    return sendError(
      res,
      Number(error?.statusCode || 500),
      String(error?.message || "Server error.")
    );
  }
}
