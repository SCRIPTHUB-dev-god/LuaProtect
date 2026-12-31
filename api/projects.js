// GET    /api/projects
// POST   /api/projects
// PATCH  /api/projects?id={projectId}
// DELETE /api/projects?id={projectId}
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
      return res.status(200).json({
        projects: projects.map(publicProject),
      });
    }

    if (req.method === "POST") {
      const body = await parseJsonBody(req);
      const project = await createProject(body);
      return res.status(201).json({ project: publicProject(project) });
    }

    const id = String(req.query?.id || "").trim();
    if (!id) return sendError(res, 400, "Project id is required.");

    if (req.method === "PATCH") {
      const body = await parseJsonBody(req);
      const project = await updateProject(id, body);
      return res.status(200).json({ project: publicProject(project) });
    }

    if (req.method === "DELETE") {
      await deleteProject(id);
      return res.status(200).json({ ok: true });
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