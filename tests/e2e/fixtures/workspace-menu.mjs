export const teamTrigger = (page) => page.getByTestId("workspace-team-trigger");
export async function selectWorkspace(page, id) {
  await teamTrigger(page).click();
  await page
    .getByTestId("workspace-team-popover")
    .locator('[role="option"][data-workspace-id="' + id + '"]')
    .click();
}
