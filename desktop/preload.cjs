const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("overview", {
  initial: () => ipcRenderer.invoke("overview:initial"),
  connect: (server, password) => ipcRenderer.invoke("overview:connect", server, password),
  refresh: () => ipcRenderer.invoke("overview:refresh"),
  disconnect: () => ipcRenderer.invoke("overview:disconnect"),
  original: draft => ipcRenderer.invoke("overview:original", draft)
});
