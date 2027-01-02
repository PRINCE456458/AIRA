(() => {
  const dialog = document.getElementById('aira-apps');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  let opener = null;
  document.querySelectorAll('[data-aira-apps]').forEach(trigger => {
    trigger.addEventListener('click', event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (dialog.open) return;
      opener = trigger;
      const menu = document.getElementById('menu');
      if (menu?.open) { menu.open = false; opener = menu.querySelector('summary'); }
      dialog.showModal();
      dialog.querySelector('.aira-apps-close')?.focus();
    });
  });
  dialog.querySelector('.aira-apps-close')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { opener?.focus(); opener = null; });
})();
