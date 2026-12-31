// GET /api/projects -> list projects with loaders
// POST /api/projects -> create project, save as a new database version
// PATCH /api/projects?id={id} -> edit project or custom ID, save as a new version
// DELETE /api/projects?id={id} -> delete project and loaders inside it
import {
  createProject,
  deleteProject,
  listProjects,
  updateProject,
} from "./_store.js";
import {
  parseJsonBody,
  publicProject,
  sendError,
  setNoStore,
} from "./_shared.js";

export default async function handler(req, res) {
  setNoStore(res);
  try {
    if (req.method === "GET") {
      const projects = await listProjects();
      return res.status(200).json({ projects: projects.map(publicProject) });
    }

    if (req.method === "POST") {
      const body = await parseJsonBody(req);
      const project = await createProject({
        name: body.name,
        type: body.type,
        placeIds: body.placeIds,
        placeId: body.placeId,
        fallbackType: body.fallbackType,
        fallbackText: body.fallbackText,
        keyless: body.keyless,
      });
      const item = publicProject(project);
      return res.status(201).json({ project: item, ...item });
    }

    if (req.method === "PATCH") {
      const url = new URL(req.url || "/", "https://luau-pro.vercel.app");
      const id = req.query?.id || url.searchParams.get("id") || "";
      if (!id) return sendError(res, 400, "Project id is required.");
      const body = await parseJsonBody(req);
      const project = await updateProject(String(id), {
        name: body.name,
        type: body.type,
        placeIds: body.placeIds,
        placeId: body.placeId,
        fallbackType: body.fallbackType,
        fallbackText: body.fallbackText,
        keyless: body.keyless,
        customId: body.customId,
      });
      const item = publicProject(project);
      return res.status(200).json({ project: item, ...item });
    }

    if (req.method === "DELETE") {
      const url = new URL(req.url || "/", "https://luau-pro.vercel.app");
      const id = req.query?.id || url.searchParams.get("id") || "";
      if (!id) return sendError(res, 400, "Project id is required.");
      const deleted = await deleteProject(String(id));
      return res.status(200).json({ ok: true, deleted: publicProject(deleted) });
    }

    res.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return sendError(res, 405, "Method not allowed.");
  } catch (error) {
    return sendError(
      res,
      Number(error?.statusCode || 500),
      String(error?.message || "Server error.")
    );
  }
}
