# TSM Core — UML Domain Model

## Propósito

Representar conceptos, responsabilidades y cardinalidades del dominio, no una copia literal de tablas.

## Alcance y leyenda

`Warehouse*` es OPTIONAL y **PLANNED V5.7**. Las clases de colaboración y dominios FUTURE se omiten para mantener legible el núcleo operativo.

```mermaid
classDiagram
    class WorkOrder {
      +identity
      +operationalState
      +cancel(reason)
      +block(reason)
    }
    class PackingList {
      +site
      +state
      +publishRevision()
    }
    class PackingListRevision {
      +number
      +state
      +immutableSnapshot
    }
    class PackingListItem {
      +sourceKey
      +quantity
      +category
      +warehouseManageable
    }
    class ProductionComponent {
      +requiredQuantity
      +assignRouteVersion()
    }
    class ProductionProcess {
      +code
      +countsPhysicalProgress
    }
    class ProductionRoute {
      +identity
      +createVersion()
    }
    class ProductionRouteVersion {
      +number
      +publish()
      +immutableWhenPublished
    }
    class RouteStep {
      +order
      +weight
      +required
    }
    class ProcessProgress {
      +state
      +completedQuantity
      +record(delta)
      +complete()
    }
    class Personnel {
      +name
      +active
    }
    class Assignment {
      +workRole
      +state
      +validity
    }
    class WorkSession {
      +state
      +start
      +finish
    }
    class ProductionEvent {
      +type
      +occurredAt
      +idempotencyKey
    }
    class ProductionIssue {
      +severity
      +state
      +resolve()
    }
    class WarehouseRequirement {
      +state
      +recalculate()
    }
    class WarehouseRequirementItem {
      +requiredQuantity
      +deliveredQuantity
      +state
    }
    class WarehouseDelivery {
      +state
      +confirm()
      +annul()
    }
    class User {
      +username
      +active
    }
    class Role {
      +key
      +active
    }
    class Permission {
      +key
    }
    class SystemModule {
      +key
      +classification
      +enabled
    }

    WorkOrder "1" *-- "0..*" PackingList
    PackingList "1" *-- "1..*" PackingListRevision
    PackingListRevision "1" *-- "1..*" PackingListItem
    PackingListItem "1" --> "0..1" ProductionComponent : generates
    ProductionComponent "0..*" --> "1" ProductionRouteVersion : executes with
    ProductionRoute "1" *-- "1..*" ProductionRouteVersion
    ProductionRouteVersion "1" *-- "1..*" RouteStep
    RouteStep "0..*" --> "1" ProductionProcess
    ProductionComponent "1" *-- "0..*" ProcessProgress
    ProcessProgress "0..*" --> "1" RouteStep
    ProcessProgress "1" *-- "0..*" Assignment
    Personnel "1" --> "0..*" Assignment
    Assignment "1" *-- "0..*" WorkSession
    ProcessProgress "1" *-- "0..*" ProductionEvent
    WorkSession "0..1" --> "0..*" ProductionEvent
    WorkOrder "1" *-- "0..*" ProductionIssue
    PackingListRevision "1" --> "0..*" WarehouseRequirement : planned V5.7
    WarehouseRequirement "1" *-- "1..*" WarehouseRequirementItem
    PackingListItem "1" --> "0..*" WarehouseRequirementItem
    WarehouseRequirement "1" *-- "0..*" WarehouseDelivery
    User "0..*" -- "0..*" Role
    Role "0..*" -- "0..*" Permission
    SystemModule ..> Permission : scopes availability
```

## Responsabilidades clave

`Assignment` autoriza/organiza trabajo; `WorkSession` demuestra tiempo real; `ProductionEvent` explica cada mutación operativa. Ninguno es intercambiable con los otros.
