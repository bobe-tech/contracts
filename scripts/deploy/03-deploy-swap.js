const { ethers, upgrades } = require("hardhat");
const { saveProxyImplementation, isDeployed } = require("../utils/deployments");
const {
  logDeploymentInfo,
  checkDeployerBalance,
  waitForConfirmations,
  verifyContractDeployed,
  getDeploymentBlock,
  isValidAddress,
  delay
} = require("../utils/helpers");
const { getConfig } = require("../utils/config");

async function main() {
  console.log("\n🚀 Starting SwapContract Deployment...\n");

  // Получаем деплоера и сеть
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const config = getConfig(network);

  // Логируем информацию о деплое
  logDeploymentInfo(network, deployer);

  // Проверяем баланс
  await checkDeployerBalance(deployer, network);

  // Проверяем не деплоен ли уже контракт
  if (isDeployed(network, "SwapContract")) {
    console.log("⚠️  SwapContract already deployed. Skipping...");
    return;
  }

  // Получаем адреса для инициализации
  const adminAddress = config.adminAddress || deployer.address;
  const fundingAddress = config.fundingAddress || deployer.address;

  if (!isValidAddress(adminAddress) || !isValidAddress(fundingAddress)) {
    throw new Error("Invalid admin or funding address");
  }

  console.log(`👤 Admin address (temporary): ${adminAddress}`);
  console.log(`   (Will be transferred to Safe later: ${config.adminMultisig})`);
  console.log(`💰 Funding address (temporary): ${fundingAddress}`);
  console.log(`   (Will be transferred to Safe later: ${config.fundingMultisig})`);

  try {
    // Деплоим SwapContract через upgradeable proxy
    console.log("\n📝 Deploying SwapContract (upgradeable)...");
    const SwapContract = await ethers.getContractFactory("SwapContract");

    const swapContract = await upgrades.deployProxy(
      SwapContract,
      [adminAddress, fundingAddress],
      {
        initializer: "initialize",
        kind: "transparent"
      }
    );

    console.log(`⏳ Waiting for deployment...`);
    await swapContract.waitForDeployment();

    const swapAddress = await swapContract.getAddress();
    console.log(`✅ SwapContract proxy deployed at: ${swapAddress}`);

    // Получаем адрес implementation
    const implementationAddress = await upgrades.erc1967.getImplementationAddress(swapAddress);
    console.log(`📄 Implementation deployed at: ${implementationAddress}`);

    // Проверяем что контракт деплоен
    await verifyContractDeployed(swapAddress, "SwapContract Proxy");
    await verifyContractDeployed(implementationAddress, "SwapContract Implementation");

    // Получаем адрес ProxyAdmin
    const proxyAdminAddress = await upgrades.erc1967.getAdminAddress(swapAddress);
    console.log(`🔐 ProxyAdmin: ${proxyAdminAddress}`);

    // Сохраняем адреса с ProxyAdmin
    saveProxyImplementation(network, "SwapContract", swapAddress, implementationAddress, proxyAdminAddress);

    // Настраиваем внешние адреса
    console.log("\n⚙️  Configuring external contracts...");

    // Устанавливаем USDT адрес
    if (config.usdtAddress && isValidAddress(config.usdtAddress)) {
      console.log(`   Setting USDT address: ${config.usdtAddress}`);
      const tx1 = await swapContract.setUsdtAddress(config.usdtAddress);
      await waitForConfirmations(tx1, 1);
      console.log(`   ✅ USDT address set`);
    } else {
      console.log(`   ⚠️  USDT address not configured yet`);
    }

    // Устанавливаем BNB Price Feed
    if (config.bnbPriceFeed && isValidAddress(config.bnbPriceFeed)) {
      console.log(`   Setting BNB Price Feed: ${config.bnbPriceFeed}`);
      const tx2 = await swapContract.setBnbPriceFeed(config.bnbPriceFeed);
      await waitForConfirmations(tx2, 1);
      console.log(`   ✅ BNB Price Feed set`);
    }

    // Устанавливаем PancakeSwap Router
    if (config.pancakeRouter && isValidAddress(config.pancakeRouter)) {
      console.log(`   Setting PancakeSwap Router: ${config.pancakeRouter}`);
      const tx3 = await swapContract.setSmartRouterAddress(config.pancakeRouter);
      await waitForConfirmations(tx3, 1);
      console.log(`   ✅ PancakeSwap Router set`);
    }

    // Проверяем параметры контракта
    console.log("\n📊 Verifying contract parameters...");
    const fundingAddr = await swapContract.fundingAddress();
    const mainTokenPrice = await swapContract.mainTokenPriceInUsdt();
    const hasAdminRole = await swapContract.hasRole(
      await swapContract.DEFAULT_ADMIN_ROLE(),
      adminAddress
    );

    console.log(`   Funding Address: ${fundingAddr}`);
    console.log(`   Main Token Price: ${ethers.formatEther(mainTokenPrice)} USDT`);
    console.log(`   Admin has DEFAULT_ADMIN_ROLE: ${hasAdminRole}`);

    // Проверяем внешние контракты
    const usdtAddr = await swapContract.usdtAddress();
    const routerAddr = await swapContract.smartRouterAddress();

    console.log("\n🔗 External Contracts:");
    console.log(`   USDT: ${usdtAddr || "Not set"}`);
    console.log(`   Router: ${routerAddr || "Not set"}`);
    console.log(`   Price Feed: ${config.bnbPriceFeed || "Not set"}`);

    console.log("\n" + "=".repeat(50));
    console.log("✅ SwapContract deployment completed successfully!");
    console.log(`📍 Proxy Address: ${swapAddress}`);
    console.log(`📄 Implementation: ${implementationAddress}`);
    console.log("⚠️  Remember to:");
    console.log("   1. Set main token address after TokenContract deployment");
    console.log("   2. Transfer BOBE tokens to this contract");
    console.log("   3. Transfer ownership to Safe multisig");
    console.log("=".repeat(50) + "\n");

  } catch (error) {
    console.error("❌ Deployment failed:", error);
    process.exit(1);
  }
}

// Запуск скрипта
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });