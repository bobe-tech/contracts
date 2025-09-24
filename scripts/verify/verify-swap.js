const { run, upgrades } = require("hardhat");
const { getDeployedAddress, loadDeployments } = require("../utils/deployments");
const { delay } = require("../utils/helpers");

async function main() {
  console.log("\n🔍 Starting SwapContract Verification...\n");
  
  const network = await ethers.provider.getNetwork();
  
  try {
    // Загружаем информацию о деплое
    const deployments = loadDeployments(network);
    
    if (!deployments.SwapContract) {
      console.log("❌ SwapContract not found in deployments");
      process.exit(1);
    }
    
    const proxyAddress = deployments.SwapContract.address;
    const implementationAddress = deployments.SwapContract.implementation;
    
    console.log(`📍 Proxy address: ${proxyAddress}`);
    console.log(`📄 Implementation address: ${implementationAddress}`);
    
    // Ждем немного перед верификацией
    console.log("\n⏳ Waiting 30 seconds for BscScan to index the contract...");
    await delay(30000);
    
    // Верифицируем implementation контракт
    console.log("\n🚀 Verifying implementation contract...");
    
    try {
      await run("verify:verify", {
        address: implementationAddress,
        constructorArguments: [],
        contract: "contracts/SwapContract.sol:SwapContract"
      });
      
      console.log("✅ Implementation verified!");
    } catch (error) {
      if (error.message.includes("Already Verified")) {
        console.log("✅ Implementation is already verified!");
      } else {
        console.log("⚠️  Implementation verification failed:", error.message);
      }
    }
    
    // Верифицируем proxy контракт
    console.log("\n🚀 Verifying proxy contract...");
    
    try {
      // Для proxy контрактов OpenZeppelin используется специальная верификация
      await run("verify:verify", {
        address: proxyAddress,
        constructorArguments: [],
      });
      
      console.log("✅ Proxy verified!");
    } catch (error) {
      if (error.message.includes("Already Verified")) {
        console.log("✅ Proxy is already verified!");
      } else {
        console.log("⚠️  Proxy verification failed:", error.message);
        console.log("   You may need to verify the proxy manually on BscScan");
      }
    }
    
    const networkName = network.chainId === 56n ? "bscscan.com" : "testnet.bscscan.com";
    
    console.log("\n✅ SwapContract verification completed!");
    console.log(`🔗 View proxy on BscScan: https://${networkName}/address/${proxyAddress}#code`);
    console.log(`🔗 View implementation on BscScan: https://${networkName}/address/${implementationAddress}#code`);
    
    console.log("\n📝 Note: For full proxy verification, you may need to:");
    console.log("   1. Go to the proxy contract on BscScan");
    console.log("   2. Click 'More Options' -> 'Is this a proxy?'");
    console.log("   3. Verify the proxy relationship");
    
  } catch (error) {
    console.error("❌ Verification failed:", error);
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