```mermaid
flowchart TD
    A["Residents / committee / workers"] --> B["PWA or WhatsApp"]
    B --> C["Cognito + API Gateway"]
    C --> D["Lambda: intake + Strands coordinator"]
    D --> E["Bedrock + Translate / Transcribe"]
    D --> F["Policy and command boundary"]
    F --> G["Step Functions workflow"]

    A --> H["Manual provider contribution"]
    H --> I["Committee / AMC verification + provider consent"]
    I --> J["DynamoDB: requests + society-approved provider directory"]
    J --> F

    G --> J
    G --> K["S3 evidence + audit"]
    G --> L["SQS delivery queue"]
    L --> M["Official Meta WhatsApp Cloud API"]
    M --> N["Approved plumbers / workers"]
    N --> B

    O["EventBridge: timers + weekly digest"] --> D
```
