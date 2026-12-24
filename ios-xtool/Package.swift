// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "CashierApp",
    platforms: [
        .iOS(.v16)
    ],
    products: [
        .library(
            name: "CashierApp",
            targets: ["CashierApp"]
        )
    ],
    targets: [
        .target(
            name: "CashierApp",
            dependencies: [],
            resources: [
                .copy("Resources/WebAssets")
            ]
        )
    ]
)
