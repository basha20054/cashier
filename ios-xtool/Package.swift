// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "CashierApp",
    platforms: [
        .iOS(.v16)
    ],
    products: [
        .executable(
            name: "CashierApp",
            targets: ["CashierApp"]
        )
    ],
    targets: [
        .executableTarget(
            name: "CashierApp",
            dependencies: [],
            resources: [
                .copy("Resources/WebAssets")
            ]
        )
    ]
)
