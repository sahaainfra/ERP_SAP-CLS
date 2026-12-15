// Drive the same controls through the phone sheet or the inline dashboard bar.
export async function withDashboardFilters(page, change) {
  const phone = page.viewportSize().width < 600;
  if (phone) await page.getByTestId('dashboard-filters-button').click();
  await change();
  const done = page.getByTestId('dashboard-filters-done');
  // URL-backed filters may have remounted the page and closed the dialog.
  if (phone && await done.isVisible()) await done.click();
}
