// GET /api/loaders -> list published loaders for index.html
// POST /api/loaders -> publish { name, source }
import { createLoader, listLoaders } from "./_store.js";
import {
  parseJsonBody,
  publicLoader,
  sendError,
  setNoStore,
} from "./_shared.js";

export default async function handler(req, res) {
  setNoStore(res);

  try {
    if (req.method === "GET") {
      const loaders = await listLoaders();
      return res.status(200).json({ loaders: loaders.map(publicLoader) });
    }

    if (req.method === "POST") {
      const body = await parseJsonBody(req);
      const loader = await createLoader({
        name: body.name,
        source: body.source ?? body.main ?? body.mainLua ?? "",
      });
      const item = publicLoader(loader);
      return res.status(201).json({ loader: item, ...item });
    }

    res.setHeader("Allow", "GET, POST");
    return sendError(res, 405, "Method not allowed.");
  } catch (error) {
    return sendError(
      res,
      Number(error?.statusCode || 500),
      String(error?.message || "Server error.")
    );
  }
}