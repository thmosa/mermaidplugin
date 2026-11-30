# Order system

Two diagrams in one Markdown file. Move the cursor between them, or choose one in the preview's
**Diagram** list.

## Order flow

```mermaid
stateDiagram-v2
  [*] --> Created
  Created --> Paid : pay
  Paid --> Shipped : ship
  Shipped --> [*]
  state Paid {
    [*] --> Authorized
    Authorized --> Captured
  }
```

## Checkout

```mermaid
sequenceDiagram
  participant Customer
  participant Shop
  participant Payment
  Customer->>Shop: Place order
  loop Until paid
    Shop->>Payment: Charge card
    Payment-->>Shop: Result
  end
  Shop-->>Customer: Confirmation
```
