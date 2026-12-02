// TSM Core — Azure Container Apps infrastructure (TEMPLATE, NOT DEPLOYED)
//
// NOTE (2026-12-01): TSM Core IS in production on Azure, but those resources
// were created by hand, not from this file. The real deployment is described
// in docs/operations/CURRENT_DEPLOYMENT.md. "Not deployed" below refers to
// this template only.
//
// Status: INTENDED/FUTURE. This template has never been run against a real
// Azure subscription. It models the design documented in
// docs/operations/AZURE_CONTAINER_APPS.md — read that document first.
//
// Deliberately NOT included here: PostgreSQL (the app already works
// against an external provider — see "What stays external" in the design
// doc; provisioning Azure Database for PostgreSQL is a separate, later
// decision), Azure Container Registry (GitHub Container Registry is the
// starting recommendation — see docs/operations/CLOUD_COST_GUARDS.md),
// custom domain / TLS binding (manual steps, see the design doc's
// "TLS / HTTPS sequence" — Bicep can express them but doing so before a
// domain is registered would be premature).
//
// Usage (illustrative — do not run without product-owner-approved values):
//   az deployment group create \
//     --resource-group <resource-group> \
//     --template-file main.bicep \
//     --parameters parameters.example.json \
//     --parameters secretKey=<generated> databaseUrl=<real> migrationsDatabaseUrl=<real>

@description('Azure region. TBD — pick for latency to users and to the chosen PostgreSQL provider.')
param location string = resourceGroup().location

@description('Name prefix for all resources in this deployment.')
param namePrefix string = 'tsm-core'

@description('Container image reference, e.g. ghcr.io/<org>/tsm-core-api:<tag>. TBD registry — see CLOUD_COST_GUARDS.md.')
param containerImage string

@description('Gunicorn bind port inside the container — must match the Dockerfile PORT default (8000).')
param targetPort int = 8000

@description('Starting CPU allocation. Conservative default for a small MES — see AZURE_CONTAINER_APPS.md sizing rationale.')
param cpuCores string = '0.5'

@description('Starting memory allocation.')
param memorySize string = '1.0Gi'

@description('Minimum replicas. Kept at 1 to avoid scale-to-zero cold starts for a shift-based operational tool.')
@minValue(1)
param minReplicas int = 1

@description('Maximum replicas. MUST stay at 1 until RATELIMIT_STORAGE_URI is backed by a shared store (Redis) — see AZURE_CONTAINER_APPS.md "The one real blocker to horizontal scaling".')
@minValue(1)
param maxReplicas int = 1

@description('Gunicorn processes per replica. More than one requires shared rate-limit storage.')
@minValue(1)
param webConcurrency int = 1

@description('Maximum PostgreSQL connections available to all app pools; 0 leaves the budget unspecified.')
@minValue(0)
param databaseConnectionBudget int = 0

@secure()
@description('Shared Redis URI required before raising workers or replicas. Credentials remain a Container Apps secret.')
param rateLimitStorageUri string = 'memory://'

@description('APP_ENV value.')
param appEnv string = 'production'

@description('Number of reverse-proxy hops in front of Gunicorn. 1 for the Container Apps ingress itself.')
param trustProxyHops int = 1

@secure()
@description('Flask SECRET_KEY. Generate a fresh random value of at least 32 characters; never reuse a development value.')
param secretKey string

@secure()
@description('Application-role PostgreSQL connection string (sslmode=require).')
param databaseUrl string

@secure()
@description('Owner-role PostgreSQL connection string used by Alembic (sslmode=require).')
param migrationsDatabaseUrl string

@secure()
@description('Google service-account JSON, single line. Leave empty if photo/document features are not needed at launch.')
param googleCredentials string = ''

@description('Optional registry login server, e.g. ghcr.io. Leave empty for a public/anonymous image pull.')
param registryServer string = ''

@description('Optional registry username. Leave empty for a public/anonymous image pull.')
param registryUsername string = ''

@secure()
@description('Optional registry password/token. Leave empty for a public/anonymous image pull.')
param registryPassword string = ''

var logAnalyticsName = '${namePrefix}-logs'
var environmentName = '${namePrefix}-env'
var containerAppName = '${namePrefix}-api'
var hasRegistryAuth = !empty(registryServer) && !empty(registryUsername)

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2022-10-01' = {
  name: logAnalyticsName
  location: location
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 30
  }
}

resource containerAppsEnvironment 'Microsoft.App/managedEnvironments@2023-05-01' = {
  name: environmentName
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logAnalytics.properties.customerId
        sharedKey: logAnalytics.listKeys().primarySharedKey
      }
    }
  }
}

resource containerApp 'Microsoft.App/containerApps@2023-05-01' = {
  name: containerAppName
  location: location
  properties: {
    managedEnvironmentId: containerAppsEnvironment.id
    configuration: {
      ingress: {
        external: true
        targetPort: targetPort
        allowInsecure: false
        transport: 'auto'
      }
      secrets: concat(
        [
          { name: 'secret-key', value: secretKey }
          { name: 'database-url', value: databaseUrl }
          { name: 'migrations-database-url', value: migrationsDatabaseUrl }
          { name: 'google-credentials', value: googleCredentials }
          { name: 'rate-limit-storage-uri', value: rateLimitStorageUri }
        ],
        hasRegistryAuth ? [
          { name: 'registry-password', value: registryPassword }
        ] : []
      )
      registries: hasRegistryAuth ? [
        {
          server: registryServer
          username: registryUsername
          passwordSecretRef: 'registry-password'
        }
      ] : []
    }
    template: {
      containers: [
        {
          name: 'tsm-core-api'
          image: containerImage
          resources: {
            cpu: json(cpuCores)
            memory: memorySize
          }
          env: [
            { name: 'APP_ENV', value: appEnv }
            { name: 'SECRET_KEY', secretRef: 'secret-key' }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
            { name: 'MIGRATIONS_DATABASE_URL', secretRef: 'migrations-database-url' }
            { name: 'GOOGLE_CREDENTIALS', secretRef: 'google-credentials' }
            { name: 'SESSION_COOKIE_SECURE', value: 'True' }
            { name: 'WTF_CSRF_SSL_STRICT', value: 'True' }
            { name: 'TRUST_PROXY_HOPS', value: string(trustProxyHops) }
            { name: 'CHECK_DATABASE_ON_STARTUP', value: 'True' }
            { name: 'RATELIMIT_STORAGE_URI', secretRef: 'rate-limit-storage-uri' }
            { name: 'WEB_CONCURRENCY', value: string(webConcurrency) }
            { name: 'APP_MAX_REPLICAS', value: string(maxReplicas) }
            { name: 'DB_CONNECTION_BUDGET', value: databaseConnectionBudget == 0 ? '' : string(databaseConnectionBudget) }
            { name: 'PORT', value: string(targetPort) }
          ]
          probes: [
            {
              type: 'Liveness'
              httpGet: {
                path: '/health/live'
                port: targetPort
              }
              initialDelaySeconds: 10
              periodSeconds: 30
            }
            {
              type: 'Readiness'
              httpGet: {
                path: '/health'
                port: targetPort
              }
              initialDelaySeconds: 5
              periodSeconds: 15
            }
          ]
        }
      ]
      scale: {
        minReplicas: minReplicas
        maxReplicas: maxReplicas
      }
    }
  }
}

output containerAppFqdn string = containerApp.properties.configuration.ingress.fqdn
output containerAppName string = containerApp.name
