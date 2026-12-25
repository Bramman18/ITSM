# EPIC-03: IT asset management

Phase 7 of the [master plan](../../01-product/development-master-plan.md): the register of equipment, who has it, its status, and purchase and warranty details (CR-0022), import of existing equipment (CR-0023), and software licences (CR-0024). Reports follow.

Equipment is recorded by people for now. Collecting details automatically needs a connection to the customer's device management (Phase 9–10).

---

## US-301 Register equipment

**As an** IT administrator, **I want** to record laptops, phones, servers and other equipment, **so that** we know what we own and where it is.

- Priority: MVP · Status: **Done** (CR-0022)

Acceptance criteria:

1. With `asset:manage` I add an asset with an asset tag (required, unique) and a category (required), and optionally manufacturer, model, serial number (unique), department, location and notes. It starts as in stock or, for shared equipment such as printers, in use.
2. The tag and the serial number are compared without regard to capital letters.
3. With `asset:read` I list and search assets by tag, serial number, manufacturer, model and the employee who has it, and filter by category and status. Retired assets are hidden unless I ask for them.
4. Assets are never deleted, only retired. Every change is audited and shown as history.
5. A department or location cannot be removed while equipment is recorded there.
6. Assets are tenant data: other organisations cannot see or change them (Row-Level Security).

## US-302 Hand equipment to an employee

**As an** IT administrator, **I want** to record who has each piece of equipment, **so that** I can get it back.

- Priority: MVP · Status: **Done** (CR-0022)

Acceptance criteria:

1. I hand an asset to an employee with the day they received it and an optional note. The day may be in the past, for what people had already.
2. At most one employee has an asset. Handing it on ends the period of the person before.
3. Lost or retired equipment, and employees who have left, are refused.
4. The asset shows who has it and who had it before; the employee's page shows their equipment.
5. If somebody else changed the asset in the meantime, my click does not overwrite it.
6. This is an option that can be switched off per customer.

## US-303 Follow the status of equipment

**As an** IT administrator, **I want** to record returns, repairs, losses and retirement, **so that** the register shows what we can use.

- Priority: MVP · Status: **Done** (CR-0022)

Acceptance criteria:

1. An asset is in stock, in use, in repair, lost or stolen, or retired.
2. Changing to in stock, lost or retired ends the employee's period; in repair does not.
3. Lost and retired need a reason. Both can be undone, for example when something is found.
4. Every change is audited with who had it and the note.

## US-304 Purchase and warranty details

**As an** IT administrator, **I want** to record purchase and warranty details, **so that** I can claim repairs and plan replacements.

- Priority: MVP · Status: **Done** (CR-0022)

Acceptance criteria:

1. Supplier, order number, purchase date, cost with currency, and the end of the warranty; all optional.
2. A cost needs a currency. The warranty cannot end before the purchase.
3. I can list equipment whose warranty ends within 90 days.
4. This is an option that can be switched off per customer; stored details are kept but hidden.

## US-305 See my own equipment and what leavers still have

**As an** employee, **I want** to see the equipment recorded as mine, **so that** I can report mistakes. **As an** IT administrator, **I want** to see what people who leave still have, **so that** nothing is lost.

- Priority: MVP · Status: **Done** (CR-0022)

Acceptance criteria:

1. An employee with a sign-in account sees their equipment on the home page, with tag, serial number and since when. No permission is needed, and they see only their own.
2. They are notified when equipment is handed to them or no longer recorded as theirs. Both are an option that can be switched off per customer.
3. A leaving checklist lists the equipment the employee still has.
4. The register can show equipment that is still with people who have left, and their page warns about it.

## US-306 Import existing equipment

**As an** IT administrator, **I want** to load the equipment we already have from a file, **so that** I do not have to type hundreds of laptops.

- Priority: MVP · Status: **Done** (CR-0023)

Acceptance criteria:

1. With `asset:manage` I choose a CSV file (from Excel, for example) or paste the rows. An example file can be downloaded.
2. Asset tag and category are required; every other field of an asset, its status, the employee who has it and since when are optional. Columns are found by their heading, in any order; common other names work too.
3. The employee is found by employee ID or work email. Without a date the equipment is recorded as received today, and the check says so.
4. The file is checked first and nothing is saved. I see every problem with its row and column, and can correct the text on the page.
5. All rows are saved or none. Assets whose tag already exists are skipped and never changed.
6. Equipment may be recorded with somebody who has left, because that is what must be found. Lost and retired need no reason here. Employees are not notified.
7. With `organisation:manage` the import can add missing departments and locations.
8. Every added asset is audited. A file has at most 2,000 rows.
9. This is an option that can be switched off per customer.

## US-307 Record software licences

**As an** IT administrator, **I want** to record the licences we bought, **so that** we know what we have and when it ends.

- Priority: MVP · Status: **Done** (CR-0024)

Acceptance criteria:

1. With `asset:manage` I add a licence for an application of the catalogue: name (once per application), type (subscription or bought once), number of seats (empty means no limit), start, end or renewal day and notes. With the purchase option also supplier, order number and cost.
2. With `asset:read` I search licences and show those that end within 60 days, are used more than bought, are with people who left, or have ended. Ended licences are hidden otherwise.
3. An application's page lists its licences.
4. Licence keys are secrets: there is no field for them, and the form asks not to write them in the notes.
5. Changes are audited and shown as history. Software licences are an option that can be switched off per customer; it needs the application catalogue.

## US-308 Give licences to employees

**As an** IT administrator, **I want** to record who uses each licence, **so that** I see free seats and take licences back.

- Priority: MVP · Status: **Done** (CR-0024)

Acceptance criteria:

1. I give a licence to a current employee, once each, and take it back. Ended licences cannot be given.
2. Giving more than was bought is possible with a clear warning, because the register must show when that happens.
3. Licences are shown on the employee's page. Those of somebody who leaves are on the leaving checklist and marked until they are taken back.
4. This is a separate option per customer.

## US-309 Compare licences with access

**As an** IT administrator, **I want** to see who has access to an application but no licence, **so that** we buy and give out the right number.

- Priority: MVP · Status: **Done** (CR-0024)

Acceptance criteria:

1. A licence shows the current employees with recorded access to its application and no valid licence for it.
2. I can give it to all of them at once.
