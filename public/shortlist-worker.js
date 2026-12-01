self.addEventListener("push", event => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    message = null;
  }
  event.waitUntil(self.registration.showNotification(message?.title || "Shortlist", {
    body: message?.body || "Check your latest matches.",
    icon: "/icon.png",
    tag: "shortlist-job-alert",
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL("/#jobs", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async windows => {
    const existing = windows.find(client => client.url.startsWith(self.location.origin + "/"));
    if (existing) {
      await existing.navigate(url);
      return existing.focus();
    }
    return self.clients.openWindow(url);
  }));
});
